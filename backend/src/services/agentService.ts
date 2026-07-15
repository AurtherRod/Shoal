/**
 * Agent Service
 *
 * Implements the Shoal_Agent prompt execution pipeline:
 * 1. Check AI credit budget (reject with 429 if exceeded)
 * 2. Fetch all active App_Connectors for the workspace (tenant isolation)
 * 3. For each running app: fetch context via connector (getSchema(), getRecentEvents())
 * 4. For stopped/uninstalled apps: include note in response
 * 5. Build LLM context window: system prompt + app schemas + fetched data + user message
 * 6. Call LLM provider, deduct credits, log prompt/response for audit
 * 7. Return response, sources, and tokens used
 */

import { query } from '../config/database';
import { checkBudget, deductCredits } from './creditService';
import {
  getWorkspaceConnectors,
  createConnectorInstance,
  ConnectorRecord,
} from './connectorService';
import { ConnectorSchema, ConnectorEvent } from '../connectors/baseConnector';
import { AppError } from '../utils/errors';
import { env } from '../config/env';

/**
 * Error code for credit budget exceeded (429 Too Many Requests).
 */
export class CreditExceededError extends AppError {
  constructor(message: string, details: Record<string, unknown> = {}) {
    super('RESOURCE_EXHAUSTED', message, details);
    this.name = 'CreditExceededError';
    // Override status code to 429
    (this as { statusCode: number }).statusCode = 429;
    Object.setPrototypeOf(this, CreditExceededError.prototype);
  }
}

/**
 * Context gathered from a single app connector.
 */
export interface AppContext {
  appName: string;
  connectorType: string;
  status: 'available' | 'unavailable';
  schema?: ConnectorSchema;
  recentEvents?: ConnectorEvent[];
  note?: string;
}

/**
 * The result of executing a prompt through the agent.
 */
export interface AgentResponse {
  response: string;
  sources: string[];
  tokens_used: number;
}

/**
 * LLM context window structure sent to the LLM provider.
 */
interface LLMContext {
  systemPrompt: string;
  appSchemas: ConnectorSchema[];
  appData: { appName: string; events: ConnectorEvent[] }[];
  unavailableApps: { appName: string; reason: string }[];
  userMessage: string;
}

/**
 * System prompt for the Shoal_Agent.
 */
const SYSTEM_PROMPT = `You are Shoal_Agent, an AI assistant that helps users query and analyze data across their deployed business applications. You have access to data from the user's running apps via App_Connectors. Answer questions based on the available data. If an app is not running, inform the user that the app must be started to access its data.`;

/**
 * Calls the LLM provider with the assembled context.
 * This is extracted as a separate function to facilitate testing/mocking.
 */
export async function callLLM(context: LLMContext): Promise<{ response: string; tokensUsed: number }> {
  const apiKey = env.LLM_API_KEY;
  const apiUrl = env.LLM_API_URL;

  // If no API key is configured, return a simulated response for development
  if (!apiKey) {
    const appNames = context.appSchemas.map((s) => s.appName);
    const unavailable = context.unavailableApps.map((a) => a.appName);
    let simulatedResponse = `Based on the data from your running apps (${appNames.join(', ')}), here is what I found regarding your query: "${context.userMessage}"`;

    if (unavailable.length > 0) {
      simulatedResponse += `\n\nNote: The following apps are currently unavailable and must be started to access their data: ${unavailable.join(', ')}`;
    }

    // Estimate tokens: ~4 chars per token for the combined input/output
    const inputLength = JSON.stringify(context).length;
    const outputLength = simulatedResponse.length;
    const estimatedTokens = Math.ceil((inputLength + outputLength) / 4);

    return { response: simulatedResponse, tokensUsed: estimatedTokens };
  }

  // Build messages for the LLM API call
  const messages = [
    { role: 'system', content: context.systemPrompt },
    {
      role: 'system',
      content: `Available app schemas:\n${JSON.stringify(context.appSchemas, null, 2)}`,
    },
  ];

  if (context.appData.length > 0) {
    messages.push({
      role: 'system',
      content: `Recent events from apps:\n${JSON.stringify(context.appData, null, 2)}`,
    });
  }

  if (context.unavailableApps.length > 0) {
    messages.push({
      role: 'system',
      content: `Unavailable apps (must be started):\n${JSON.stringify(context.unavailableApps, null, 2)}`,
    });
  }

  messages.push({ role: 'user', content: context.userMessage });

  const response = await fetch(`${apiUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: 'gpt-4o-mini',
      messages,
      max_tokens: 2000,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new AppError('ORCHESTRATOR_ERROR', `LLM provider error: ${response.status} ${errorText}`);
  }

  const data = (await response.json()) as {
    choices: Array<{ message: { content: string } }>;
    usage: { total_tokens: number };
  };

  return {
    response: data.choices[0]?.message?.content || 'No response generated',
    tokensUsed: data.usage?.total_tokens || 0,
  };
}

/**
 * Executes a user prompt through the Shoal_Agent.
 *
 * @param workspaceId - The workspace UUID (tenant isolation boundary)
 * @param userId - The authenticated user's ID
 * @param message - The user's prompt message
 * @returns Agent response with sources and token usage
 */
export async function executePrompt(
  workspaceId: string,
  userId: string,
  message: string
): Promise<AgentResponse> {
  // Step 1: Check AI credit budget
  const budget = await checkBudget(workspaceId);
  if (!budget.allowed) {
    throw new CreditExceededError('Daily AI credit limit exceeded for this workspace', {
      dailyLimit: budget.limit,
      usedToday: budget.used,
      remaining: 0,
    });
  }

  // Step 2: Fetch all active connectors for this workspace (tenant isolation)
  const connectors = await getWorkspaceConnectors(workspaceId);

  // Step 3: Get app instance statuses to determine which are running
  const appInstances = await query(
    `SELECT id, app_name, status FROM app_instances WHERE workspace_id = $1`,
    [workspaceId]
  );

  const instanceStatusMap = new Map<string, string>();
  for (const instance of appInstances.rows) {
    instanceStatusMap.set(instance.id, instance.status);
  }

  // Step 4: For each connector, fetch context or note unavailability
  const appContexts: AppContext[] = [];
  const appSchemas: ConnectorSchema[] = [];
  const appData: { appName: string; events: ConnectorEvent[] }[] = [];
  const unavailableApps: { appName: string; reason: string }[] = [];
  const sources: string[] = [];

  for (const connectorRecord of connectors) {
    const appStatus = instanceStatusMap.get(connectorRecord.app_instance_id);

    if (appStatus === 'running') {
      try {
        const connector = createConnectorInstance(connectorRecord);
        const schema = await connector.getSchema();
        const since = new Date(Date.now() - 24 * 60 * 60 * 1000); // Last 24 hours
        const events = await connector.getRecentEvents(since);

        appSchemas.push(schema);
        appData.push({ appName: connectorRecord.connector_type, events });
        sources.push(connectorRecord.connector_type);

        appContexts.push({
          appName: connectorRecord.connector_type,
          connectorType: connectorRecord.connector_type,
          status: 'available',
          schema,
          recentEvents: events,
        });
      } catch (error) {
        // If connector fails, note it as unavailable
        appContexts.push({
          appName: connectorRecord.connector_type,
          connectorType: connectorRecord.connector_type,
          status: 'unavailable',
          note: `Failed to fetch data from ${connectorRecord.connector_type}: ${error instanceof Error ? error.message : 'Unknown error'}`,
        });
        unavailableApps.push({
          appName: connectorRecord.connector_type,
          reason: `Connection error: ${error instanceof Error ? error.message : 'Unknown error'}`,
        });
      }
    } else {
      // App is stopped, error, or in another non-running state
      const reason =
        appStatus === 'stopped'
          ? `${connectorRecord.connector_type} is currently stopped. Please start the app to access its data.`
          : `${connectorRecord.connector_type} is currently unavailable (status: ${appStatus || 'unknown'}).`;

      appContexts.push({
        appName: connectorRecord.connector_type,
        connectorType: connectorRecord.connector_type,
        status: 'unavailable',
        note: reason,
      });
      unavailableApps.push({
        appName: connectorRecord.connector_type,
        reason,
      });
    }
  }

  // Step 5: Build LLM context window
  const llmContext: LLMContext = {
    systemPrompt: SYSTEM_PROMPT,
    appSchemas,
    appData,
    unavailableApps,
    userMessage: message,
  };

  // Step 6: Call LLM provider
  const llmResult = await callLLM(llmContext);

  // Step 7: Deduct credits
  await deductCredits(workspaceId, llmResult.tokensUsed);

  // Step 8: Log prompt/response for audit
  await logAuditEntry(workspaceId, userId, message, llmResult.response, llmResult.tokensUsed);

  return {
    response: llmResult.response,
    sources,
    tokens_used: llmResult.tokensUsed,
  };
}

/**
 * Logs the agent prompt and response for audit purposes.
 */
async function logAuditEntry(
  workspaceId: string,
  userId: string,
  prompt: string,
  response: string,
  tokensUsed: number
): Promise<void> {
  try {
    await query(
      `INSERT INTO agent_audit_log (workspace_id, user_id, prompt, response, tokens_used, created_at)
       VALUES ($1, $2, $3, $4, $5, NOW())`,
      [workspaceId, userId, prompt, response, tokensUsed]
    );
  } catch (error) {
    // Audit log failure should not block the response
    console.error('Failed to log audit entry:', error);
  }
}

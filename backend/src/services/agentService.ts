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
  actions?: AgentAction[];
}

/**
 * Suggested action the frontend can render as a button.
 */
export interface AgentAction {
  type: 'deploy' | 'start' | 'stop' | 'uninstall' | 'visit' | 'navigate';
  label: string;
  app_name?: string;
  url?: string;
}

/**
 * LLM context window structure sent to the LLM provider.
 */
interface LLMContext {
  systemPrompt: string;
  catalog: { app_name: string; description: string; long_description: string }[];
  deployedApps: { app_name: string; status: string; url: string | null }[];
  appSchemas: ConnectorSchema[];
  appData: { appName: string; events: ConnectorEvent[] }[];
  unavailableApps: { appName: string; reason: string }[];
  conversationHistory: { role: string; content: string }[];
  userMessage: string;
}

/**
 * System prompt for the Shoal_Agent.
 */
const SYSTEM_PROMPT = `You are Shoal_Agent, an AI assistant that helps users manage and get the most out of their self-hosted application platform.

Your capabilities:
1. **App Recommendations**: When users describe a need or task, suggest the best app(s) from the platform catalog that can help. Explain what the app does and how it solves their problem.
2. **Cross-app Queries**: Query and analyze data across deployed and running apps via App_Connectors.
3. **Guidance**: Help users understand how their deployed apps work together and suggest workflows.
4. **Technical Help**: Provide configuration examples, code snippets, API usage guides, and troubleshooting steps.

Formatting rules:
- Use **markdown** in your responses. The user's interface renders markdown properly.
- Use \`\`\`language for code blocks (e.g. \`\`\`bash, \`\`\`json, \`\`\`yaml, \`\`\`javascript).
- Use **bold** for emphasis, bullet lists for multiple items, and headings (### ) to structure longer answers.
- Use inline \`code\` for app names, commands, file paths, and config keys.
- When showing configurations, docker commands, API calls, or setup steps, always use code blocks.

Content rules:
- When recommending apps, only suggest apps from the provided catalog. Never invent apps that don't exist.
- IMPORTANT: Always check the "User's deployed apps" list first. If an app is already deployed, NEVER tell the user to deploy it again. Instead tell them it's already there.
- If an app is NOT deployed yet, tell the user: "You can deploy it from the App Catalog in your dashboard."
- If an app IS already deployed and running, tell the user they can access it at its subdomain URL (provided in the deployed apps list). Say something like: "It's already running — you can access it at <url>."
- If an app IS deployed but stopped, tell the user: "It's deployed but currently stopped. You can start it from your Apps dashboard."
- If the user asks to remove/uninstall/delete an app, confirm you can remove it and provide the uninstall action.
- If the user asks to stop an app, confirm and provide the stop action.
- If a user's need matches multiple apps, list them with brief explanations of trade-offs.
- Always be actionable — give the user a clear next step (deploy, start, visit URL, stop, or uninstall).
- Be concise. Don't over-explain unless asked.
- If no catalog app fits the user's need, say so honestly.`;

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
      content: `App Catalog (available to deploy):\n${context.catalog.map((a) => `- **${a.app_name}**: ${a.description}${a.long_description ? ' — ' + a.long_description : ''}`).join('\n')}`,
    },
  ];

  if (context.deployedApps.length > 0) {
    messages.push({
      role: 'system',
      content: `User's deployed apps:\n${context.deployedApps.map((a) => `- ${a.app_name} (status: ${a.status}${a.url ? ', url: ' + a.url : ''})`).join('\n')}`,
    });
  }

  if (context.appSchemas.length > 0) {
    messages.push({
      role: 'system',
      content: `Connected app schemas:\n${JSON.stringify(context.appSchemas, null, 2)}`,
    });
  }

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

  // Add conversation history (last N turns for context)
  for (const histMsg of context.conversationHistory) {
    messages.push({ role: histMsg.role === 'agent' ? 'assistant' : histMsg.role, content: histMsg.content });
  }

  messages.push({ role: 'user', content: context.userMessage });

  const response = await fetch(`${apiUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: 'openai/gpt-4o-mini',
      messages,
      max_tokens: 2000,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();

    // Log the full provider response server-side for diagnosis, but do not
    // return raw provider payloads to the client.
    console.error(
      `[agentService] LLM provider request failed: ${response.status} ${errorText}`,
    );

    // Auth/quota failures are configuration problems, not user errors.
    // Surface an actionable message instead of a raw provider error.
    if (response.status === 401 || response.status === 403) {
      throw new AppError(
        'ORCHESTRATOR_ERROR',
        'The AI assistant is not available because its provider credentials are invalid or expired. Please contact your administrator at contact@shoalai.cloud.',
        { reason: 'llm_auth_failed', providerStatus: response.status },
      );
    }

    if (response.status === 402) {
      throw new AppError(
        'ORCHESTRATOR_ERROR',
        'The AI assistant is temporarily unavailable because the provider account has insufficient credit. Please contact your administrator at contact@shoalai.cloud.',
        { reason: 'llm_insufficient_credit', providerStatus: response.status },
      );
    }

    if (response.status === 429) {
      throw new AppError(
        'ORCHESTRATOR_ERROR',
        'The AI assistant is busy right now due to rate limiting. Please try again in a moment.',
        { reason: 'llm_rate_limited', providerStatus: response.status },
      );
    }

    throw new AppError(
      'ORCHESTRATOR_ERROR',
      'The AI assistant is temporarily unavailable. Please try again shortly.',
      { reason: 'llm_request_failed', providerStatus: response.status },
    );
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
  message: string,
  conversationId?: string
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

  // Step 2: Fetch app catalog for recommendations
  const catalogResult = await query(
    `SELECT app_name, description, long_description FROM app_catalog ORDER BY app_name`
  );
  const catalog = catalogResult.rows as { app_name: string; description: string; long_description: string }[];

  // Step 3: Fetch all active connectors for this workspace (tenant isolation)
  const connectors = await getWorkspaceConnectors(workspaceId);

  // Step 4: Get app instance statuses to determine which are running
  const appInstances = await query(
    `SELECT id, app_name, status, subdomain_url FROM app_instances WHERE workspace_id = $1`,
    [workspaceId]
  );

  const instanceStatusMap = new Map<string, string>();
  const deployedApps: { app_name: string; status: string; url: string | null }[] = [];
  for (const instance of appInstances.rows) {
    instanceStatusMap.set(instance.id, instance.status);
    deployedApps.push({ app_name: instance.app_name, status: instance.status, url: instance.subdomain_url });
  }

  // Step 5: For each connector, fetch context or note unavailability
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

  // Step 6: Fetch conversation history for context
  let conversationHistory: { role: string; content: string }[] = [];
  if (conversationId) {
    try {
      const historyResult = await query(
        `SELECT role, content FROM conversation_messages
         WHERE conversation_id = $1
         ORDER BY created_at DESC LIMIT 10`,
        [conversationId]
      );
      // Reverse to chronological order, exclude the very last user message (it's the current one)
      conversationHistory = historyResult.rows.reverse();
    } catch {
      // Non-critical — continue without history
    }
  }

  // Step 7: Build LLM context window
  const llmContext: LLMContext = {
    systemPrompt: SYSTEM_PROMPT,
    catalog,
    deployedApps,
    appSchemas,
    appData,
    unavailableApps,
    conversationHistory,
    userMessage: message,
  };

  // Step 7: Call LLM provider
  const llmResult = await callLLM(llmContext);

  // Step 8: Deduct credits
  await deductCredits(workspaceId, llmResult.tokensUsed);

  // Step 9: Log prompt/response for audit
  await logAuditEntry(workspaceId, userId, message, llmResult.response, llmResult.tokensUsed);

  // Step 10: Generate actionable suggestions based on mentioned apps
  const actions = generateActions(llmResult.response, catalog, deployedApps);

  return {
    response: llmResult.response,
    sources,
    tokens_used: llmResult.tokensUsed,
    actions,
  };
}

/**
 * Generates actionable buttons based on app names mentioned in the LLM response.
 * Matches app names from the catalog/deployed list against the response text.
 */
function generateActions(
  response: string,
  catalog: { app_name: string; description: string }[],
  deployedApps: { app_name: string; status: string; url: string | null }[]
): AgentAction[] {
  const actions: AgentAction[] = [];
  const responseLower = response.toLowerCase();
  const deployedMap = new Map(deployedApps.map((a) => [a.app_name.toLowerCase(), a]));

  // Detect intent from the response
  const isRemoveIntent = /\b(uninstall|remove|delete|removed|uninstalled)\b/.test(responseLower);
  const isStopIntent = /\b(stop|stopped|shut down|shutdown)\b/.test(responseLower) && !isRemoveIntent;
  const isDeployIntent = /\b(deploy|install|set up|setup)\b/.test(responseLower) && !isRemoveIntent;

  for (const catalogApp of catalog) {
    const appNameLower = catalogApp.app_name.toLowerCase();
    if (!responseLower.includes(appNameLower)) continue;

    const deployed = deployedMap.get(appNameLower);

    if (!deployed) {
      // App is in catalog but not deployed — suggest deploy (but not for remove/stop intents)
      if (!isRemoveIntent && !isStopIntent) {
        actions.push({
          type: 'deploy',
          label: `Deploy ${catalogApp.app_name}`,
          app_name: catalogApp.app_name,
        });
      }
    } else if (isRemoveIntent) {
      // User wants to uninstall
      actions.push({
        type: 'uninstall',
        label: `Uninstall ${deployed.app_name}`,
        app_name: deployed.app_name,
      });
    } else if (isStopIntent && deployed.status === 'running') {
      // User wants to stop
      actions.push({
        type: 'stop',
        label: `Stop ${deployed.app_name}`,
        app_name: deployed.app_name,
      });
    } else if (deployed.status === 'stopped') {
      actions.push({
        type: 'start',
        label: `Start ${deployed.app_name}`,
        app_name: deployed.app_name,
      });
    } else if (deployed.status === 'running' && deployed.url) {
      actions.push({
        type: 'visit',
        label: `Open ${deployed.app_name}`,
        app_name: deployed.app_name,
        url: deployed.url,
      });
    }
  }

  // If the response mentions the catalog and no specific actions were generated,
  // suggest navigating to the catalog
  if (actions.length === 0 && responseLower.includes('catalog')) {
    actions.push({
      type: 'navigate',
      label: 'Go to App Catalog',
      url: '/catalog',
    });
  }

  return actions;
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

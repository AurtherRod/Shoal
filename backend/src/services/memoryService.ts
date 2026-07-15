import Docker from 'dockerode';
import { query } from '../config/database';
import { env } from '../config/env';
import { ResourceExhaustedError, ResourceVerificationUnavailableError } from '../utils/errors';

/**
 * Memory Management Service
 *
 * Manages the memory budget for app deployments on the VPS.
 *
 * Budget model:
 *   Total VPS RAM:           8192 MB
 *   Infrastructure Reserved: 2048 MB
 *   Available for Apps:      6144 MB
 *
 * 90% VPS threshold: if actual Docker-reported usage exceeds 7372 MB,
 * all new deployments are blocked regardless of tracked budget.
 */

const TOTAL_VPS_RAM_MB = 8192;
const INFRASTRUCTURE_RESERVED_MB = 2048;
const APP_BUDGET_MB = TOTAL_VPS_RAM_MB - INFRASTRUCTURE_RESERVED_MB; // 6144
const VPS_THRESHOLD_PERCENT = 0.9;
const VPS_THRESHOLD_MB = Math.floor(TOTAL_VPS_RAM_MB * VPS_THRESHOLD_PERCENT); // 7372

let dockerInstance: Docker | null = null;

function getDocker(): Docker {
  if (!dockerInstance) {
    dockerInstance = new Docker({ socketPath: env.DOCKER_SOCKET_PATH });
  }
  return dockerInstance;
}

/**
 * Returns the available memory budget in MB for new app deployments.
 * Calculated as: 6144 - SUM(memory_limit_mb of running/deploying instances)
 */
export async function getAvailableBudget(): Promise<number> {
  const result = await query(
    `SELECT COALESCE(SUM(memory_limit_mb), 0) AS total_allocated
     FROM app_instances
     WHERE status IN ('running', 'deploying')`
  );
  const totalAllocated = parseInt(result.rows[0].total_allocated, 10);
  return APP_BUDGET_MB - totalAllocated;
}

/**
 * Checks if a deployment with the given memory requirement can proceed.
 * Returns true if the budget allows the deployment.
 */
export async function canDeploy(memoryMb: number): Promise<boolean> {
  const available = await getAvailableBudget();
  return memoryMb <= available;
}

/**
 * Tracks memory allocation for an app instance.
 * The app_instances table already stores memory_limit_mb, so this method
 * verifies the allocation is recorded. In practice, the INSERT/UPDATE
 * of the app_instances row during deployment handles the allocation.
 * This method serves as an explicit allocation confirmation step.
 */
export async function allocate(instanceId: string, memoryMb: number): Promise<void> {
  await query(
    `UPDATE app_instances SET memory_limit_mb = $1 WHERE id = $2`,
    [memoryMb, instanceId]
  );
}

/**
 * Releases allocated memory for an app instance by updating its status
 * so it no longer counts toward the running budget.
 * This is called when an instance is stopped, errored, or removed.
 */
export async function release(instanceId: string): Promise<void> {
  await query(
    `UPDATE app_instances SET status = 'stopped', updated_at = NOW() WHERE id = $1`,
    [instanceId]
  );
}

/**
 * Queries Docker for actual VPS memory usage and checks if the 90% threshold
 * is exceeded. If Docker is unreachable, throws RESOURCE_VERIFICATION_UNAVAILABLE.
 *
 * Returns an object with:
 *   - blocked: true if actual usage > 90% of 8192 MB (7372 MB)
 *   - usageMb: current actual memory usage in MB
 *   - availableMb: remaining memory before threshold
 */
export async function checkVpsThreshold(): Promise<{
  blocked: boolean;
  usageMb: number;
  availableMb: number;
}> {
  const docker = getDocker();

  try {
    const info = await docker.info();
    // Docker info returns MemTotal in bytes for the host
    const totalMemBytes = info.MemTotal || 0;
    // MemoryLimit check - Docker info doesn't directly expose "used" system memory,
    // but we can derive it from containers' usage via docker system info or use
    // MemTotal - MemFree approximation.
    // Docker's `info()` gives MemTotal. For actual usage we query container stats.
    const containers = await docker.listContainers({ all: false }); // only running
    let totalUsageBytes = 0;

    for (const containerInfo of containers) {
      try {
        const container = docker.getContainer(containerInfo.Id);
        const stats = await container.stats({ stream: false });
        // memory_stats.usage gives current memory usage in bytes
        if (stats.memory_stats && stats.memory_stats.usage) {
          totalUsageBytes += stats.memory_stats.usage;
        }
      } catch {
        // Skip containers that fail to return stats
      }
    }

    // Add estimated infrastructure overhead (non-containerized processes)
    // We use Docker's MemTotal vs available to estimate system-wide usage
    const containerUsageMb = Math.ceil(totalUsageBytes / (1024 * 1024));
    // Use total container usage + infrastructure reserved as a conservative estimate
    const estimatedTotalUsageMb = containerUsageMb + INFRASTRUCTURE_RESERVED_MB;

    const blocked = estimatedTotalUsageMb > VPS_THRESHOLD_MB;
    const availableMb = Math.max(0, VPS_THRESHOLD_MB - estimatedTotalUsageMb);

    return {
      blocked,
      usageMb: estimatedTotalUsageMb,
      availableMb,
    };
  } catch (error) {
    throw new ResourceVerificationUnavailableError(
      'Resource verification temporarily unavailable'
    );
  }
}

/**
 * Comprehensive pre-deployment check that verifies both:
 * 1. The tracked memory budget allows the deployment
 * 2. The actual VPS memory usage is below the 90% threshold (skipped in development)
 *
 * Throws ResourceExhaustedError if budget is insufficient.
 * Throws ResourceVerificationUnavailableError if Docker is unreachable (production only).
 */
export async function preDeploymentCheck(memoryMb: number): Promise<void> {
  // Check tracked budget first
  const available = await getAvailableBudget();
  if (memoryMb > available) {
    throw new ResourceExhaustedError(
      `Insufficient memory to deploy (requires ${memoryMb} MB, available: ${available} MB)`,
      { requiredMb: memoryMb, availableMb: available }
    );
  }

  // Skip Docker threshold check in development (Docker may not be available)
  if (env.NODE_ENV === 'development') {
    return;
  }

  // Check actual VPS threshold
  const threshold = await checkVpsThreshold();
  if (threshold.blocked) {
    throw new ResourceExhaustedError(
      `VPS memory usage exceeds 90% threshold (current: ${threshold.usageMb} MB, threshold: ${VPS_THRESHOLD_MB} MB)`,
      { currentUsageMb: threshold.usageMb, thresholdMb: VPS_THRESHOLD_MB, availableMb: threshold.availableMb }
    );
  }
}

/**
 * Returns a summary of the current memory state for the health endpoint.
 */
export async function getMemoryStatus(): Promise<{
  infrastructureReservedMb: number;
  totalAllocatedToAppsMb: number;
  availableBudgetMb: number;
  runningInstances: number;
}> {
  const result = await query(
    `SELECT
       COALESCE(SUM(memory_limit_mb), 0) AS total_allocated,
       COUNT(*) AS running_count
     FROM app_instances
     WHERE status IN ('running', 'deploying')`
  );
  const totalAllocated = parseInt(result.rows[0].total_allocated, 10);
  const runningCount = parseInt(result.rows[0].running_count, 10);

  return {
    infrastructureReservedMb: INFRASTRUCTURE_RESERVED_MB,
    totalAllocatedToAppsMb: totalAllocated,
    availableBudgetMb: APP_BUDGET_MB - totalAllocated,
    runningInstances: runningCount,
  };
}

// Export constants for testing
export const constants = {
  TOTAL_VPS_RAM_MB,
  INFRASTRUCTURE_RESERVED_MB,
  APP_BUDGET_MB,
  VPS_THRESHOLD_PERCENT,
  VPS_THRESHOLD_MB,
};

// For testing: allow injecting a mock Docker instance
export function _setDockerInstance(docker: Docker | null): void {
  dockerInstance = docker;
}

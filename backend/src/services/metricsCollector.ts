import Docker from 'dockerode';
import { query } from '../config/database';
import { env } from '../config/env';

const COLLECTION_INTERVAL_MS = 60_000; // every 60s
let intervalHandle: ReturnType<typeof setInterval> | null = null;

/**
 * Collects CPU, memory, and network stats from running Docker containers
 * and stores them in the app_metrics table.
 */
async function collectMetrics(): Promise<void> {
  try {
    // Get all running app instances with a container ID
    const result = await query(
      `SELECT id, swarm_service_id FROM app_instances WHERE status = 'running' AND swarm_service_id IS NOT NULL`
    );

    if (result.rows.length === 0) return;

    const docker = new Docker({ socketPath: env.DOCKER_SOCKET_PATH });

    for (const instance of result.rows) {
      try {
        const container = docker.getContainer(instance.swarm_service_id);
        const stats = await container.stats({ stream: false });

        // Calculate CPU percentage
        const cpuDelta = stats.cpu_stats.cpu_usage.total_usage - (stats.precpu_stats?.cpu_usage?.total_usage || 0);
        const systemDelta = stats.cpu_stats.system_cpu_usage - (stats.precpu_stats?.system_cpu_usage || 0);
        const numCpus = stats.cpu_stats.online_cpus || stats.cpu_stats.cpu_usage.percpu_usage?.length || 1;
        const cpuPercent = systemDelta > 0 ? (cpuDelta / systemDelta) * numCpus * 100 : 0;

        // Memory
        const memoryUsageMb = (stats.memory_stats?.usage || 0) / (1024 * 1024);
        const memoryLimitMb = (stats.memory_stats?.limit || 0) / (1024 * 1024);

        // Network
        let rxBytes = 0;
        let txBytes = 0;
        if (stats.networks) {
          for (const net of Object.values(stats.networks) as { rx_bytes: number; tx_bytes: number }[]) {
            rxBytes += net.rx_bytes || 0;
            txBytes += net.tx_bytes || 0;
          }
        }

        await query(
          `INSERT INTO app_metrics (app_instance_id, cpu_percent, memory_usage_mb, memory_limit_mb, network_rx_bytes, network_tx_bytes)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [instance.id, cpuPercent.toFixed(2), memoryUsageMb.toFixed(1), memoryLimitMb.toFixed(1), rxBytes, txBytes]
        );
      } catch {
        // Container might have stopped between query and stats — skip it
      }
    }
  } catch (err) {
    console.error('[MetricsCollector] Error collecting metrics:', err);
  }
}

/**
 * Start the periodic metrics collection.
 */
export function startMetricsCollector(): void {
  if (intervalHandle) return;
  console.log('[MetricsCollector] Started (interval: 60s)');
  // Collect immediately on start
  collectMetrics();
  intervalHandle = setInterval(collectMetrics, COLLECTION_INTERVAL_MS);
}

/**
 * Stop the periodic metrics collection.
 */
export function stopMetricsCollector(): void {
  if (intervalHandle) {
    clearInterval(intervalHandle);
    intervalHandle = null;
    console.log('[MetricsCollector] Stopped');
  }
}

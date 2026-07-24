import app from './app';
import { startEventListener, stopEventListener } from './services/eventListener';
import { startMetricsCollector, stopMetricsCollector } from './services/metricsCollector';

const PORT = process.env.PORT || 3000;

const server = app.listen(PORT, () => {
  console.log(`ShoalAI Backend API listening on port ${PORT}`);

  // Start Docker event listener for OOM kills (non-blocking)
  startEventListener().catch((err) => {
    console.error('Failed to start Docker event listener:', err.message || err);
  });

  // Start metrics collection
  startMetricsCollector();
});

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('SIGTERM received, shutting down gracefully...');
  stopEventListener();
  stopMetricsCollector();
  server.close(() => {
    console.log('Server closed');
    process.exit(0);
  });
});

process.on('SIGINT', () => {
  console.log('SIGINT received, shutting down gracefully...');
  stopEventListener();
  stopMetricsCollector();
  server.close(() => {
    console.log('Server closed');
    process.exit(0);
  });
});

export default server;

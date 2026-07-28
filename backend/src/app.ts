import express from 'express';
import cors from 'cors';
import path from 'path';
import { requestLogger } from './middleware/requestLogger';
import { authenticate } from './middleware/authenticate';
import { errorHandler } from './middleware/errorHandler';
import authRoutes from './routes/auth';
import workspaceRoutes from './routes/workspaces';
import catalogRoutes from './routes/catalog';
import appsRoutes from './routes/apps';
import agentRoutes from './routes/agent';
import conversationRoutes from './routes/conversations';
import adminRoutes from './routes/admin';
import { serverRoutes, serverAdminRoutes } from './routes/servers';
import { getMemoryStatus } from './services/memoryService';

const app = express();

// --- Middleware order: CORS → Logger → JSON parser → Auth (selective) → Routes → Error handler ---

// 1. CORS - allow all origins for MVP
app.use(cors());

// 2. Request logging (simple stdout JSON)
app.use(requestLogger);

// 3. JSON body parser
app.use(express.json());

// 4. Health check endpoint (no auth required - registered before global auth)
app.get('/api/health', async (_req, res) => {
  let memory: {
    infrastructure_reserved_mb: number;
    total_allocated_to_apps_mb: number;
    available_capacity_mb: number;
    running_instances: number;
  } | null = null;

  try {
    const status = await getMemoryStatus();
    memory = {
      infrastructure_reserved_mb: status.infrastructureReservedMb,
      total_allocated_to_apps_mb: status.totalAllocatedToAppsMb,
      available_capacity_mb: status.availableBudgetMb,
      running_instances: status.runningInstances,
    };
  } catch {
    // If memory status is unavailable, health endpoint still returns ok
    memory = null;
  }

  res.json({ status: 'ok', memory });
});

// 5. Auth routes (no auth required - registered before global auth)
app.use('/api/auth', authRoutes);

// 6. Serve frontend static files (no auth required)
const publicDir = path.join(__dirname, '..', 'public');
app.use(express.static(publicDir));

// 7. Global authentication middleware (applies to all subsequent API routes)
//    Routes registered above (health, auth, static) are not affected.
app.use('/api', authenticate);

// 8. Protected API routes (all require valid JWT)
app.use('/api/workspaces', workspaceRoutes);
app.use('/api/catalog', catalogRoutes);
app.use('/api/workspaces/:wsId/apps', appsRoutes);
app.use('/api/workspaces/:wsId/agent', agentRoutes);
app.use('/api/workspaces/:wsId/conversations', conversationRoutes);
app.use('/api/workspaces/:wsId/server', serverRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/admin', serverAdminRoutes);

// 9. SPA fallback — serve index.html for non-API routes (client-side routing)
app.use((req, res, next) => {
  if (req.path.startsWith('/api')) {
    // API 404
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: 'The requested endpoint does not exist',
        details: {},
      },
    });
  } else {
    // SPA fallback
    res.sendFile(path.join(publicDir, 'index.html'), (err) => {
      if (err) next(err);
    });
  }
});

// 10. Global error handler (must be registered last)
app.use(errorHandler);

export default app;

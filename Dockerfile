# =============================================================================
# Shoal Platform - Multi-stage Docker build
# Builds both frontend (Vite/React) and backend (Node/Express) into one image.
# Frontend is served as static files by the backend.
# =============================================================================

# Stage 1: Build Frontend
FROM node:20-alpine AS frontend-builder

WORKDIR /app/frontend

COPY frontend/package.json ./
RUN npm install --legacy-peer-deps

COPY frontend/ ./
RUN npm run build

# Stage 2: Build Backend
FROM node:20-alpine AS backend-builder

WORKDIR /app

COPY backend/package.json ./
RUN npm install --ignore-scripts

COPY backend/tsconfig.json ./
COPY backend/src/ ./src/

RUN npm run build

# Stage 3: Production
FROM node:20-alpine AS production

WORKDIR /app

ENV NODE_ENV=production

# Install production dependencies
COPY backend/package.json ./
RUN npm install --omit=dev && npm cache clean --force

# Install openssh-client for SSH-based server bootstrapping and deployments
RUN apk add --no-cache openssh-client

# Copy compiled backend
COPY --from=backend-builder /app/dist ./dist

# Copy built frontend to serve statically
COPY --from=frontend-builder /app/frontend/dist ./public

# Copy migrations for runtime execution
COPY backend/migrations/ ./migrations/

# Create non-root user
RUN addgroup -S shoal && adduser -S shoal -G shoal
RUN chown -R shoal:shoal /app
USER shoal

EXPOSE 3000

# Health check
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:3000/api/health || exit 1

CMD ["node", "dist/server.js"]

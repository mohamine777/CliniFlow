# Candidate build; verify base image digests and dependency findings before production rollout.
FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm ci --ignore-scripts --no-audit --no-fund
# Browser traffic stays on the same origin; ingress routes /api directly to NestJS.
ENV NEXT_PUBLIC_API_BASE=/api/v1 API_INTERNAL_URL=http://api:4000
RUN npm run build && npm prune --omit=dev --ignore-scripts --no-audit --no-fund

FROM node:24-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
COPY --from=build --chown=node:node /app/package.json /app/package-lock.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/apps ./apps
COPY --from=build --chown=node:node /app/packages ./packages
USER node
CMD ["node","apps/api/dist/main.js"]

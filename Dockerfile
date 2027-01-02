# The whole system in one image. The apps know each other as 127.0.0.1, and so does the browser, whose one cookie signs in to all of them.
FROM oven/bun:1.4.2 AS bun

FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends redis-server ca-certificates && rm -rf /var/lib/apt/lists/* \
 && npm install -g @anthropic-ai/claude-code@2.1.358
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
ENV REDISMS_SYSTEM_BINARY=/usr/bin/redis-server NEXT_TELEMETRY_DISABLED=1 DISABLE_AUTOUPDATER=1
RUN mkdir /app /data && chown node:node /app /data
USER node
WORKDIR /app
COPY --chown=node:node . .
RUN bun install --frozen-lockfile && rm -rf node_modules/.bun/@embedded-postgres*
# One after another: together the Next.js builds need more memory than Docker often has.
RUN for app in hub pc-builder parcel-analysis northdesk-sales-assistant writing-assistant invoice-assistant; do bun run --cwd apps/$app build || exit 1; done
RUN for app in auth hub northdesk-sales-assistant parcel-analysis invoice-assistant; do ln -s /data/$app apps/$app/.local; done
VOLUME /data
HEALTHCHECK --interval=30s --start-period=60s --timeout=10s CMD ["bun", "docker/health.ts"]
CMD ["bun", "docker/start.ts"]

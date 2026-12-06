FROM node:22-bookworm-slim AS node
FROM python:3.12-slim-bookworm
COPY --from=node /usr/local/bin/node /usr/local/bin/node
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && pip install --no-cache-dir 'yt-dlp[default]==2026.11.23'
WORKDIR /app
COPY worker/server.mjs worker/server.mjs
COPY lib/video-links.ts lib/video-links.ts
USER 65534:65534
EXPOSE 8080
CMD ["node", "--experimental-strip-types", "worker/server.mjs"]

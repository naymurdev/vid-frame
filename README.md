# vid-frame

Next.js App Router + strict TypeScript. Deploy the frontend and import API route together on Netlify. An optional self-hosted media worker adds platform extraction with yt-dlp and FFmpeg.

## Development

Node.js 22+. Run npm install, npm run dev. Local files and direct HTTPS video URLs (CORS permitting) work without credentials. The import route attempts to resolve direct video links from publicly accessible page metadata for X, Facebook and YouTube. It does not bypass login, DRM, challenges, or signature restrictions. This is best-effort, not a full replacement for Cobalt. X API access is optional via X_BEARER_TOKEN for posts that expose media through the official API. YouTube's official API does not support arbitrary video downloads; use only authorized media and observe platform terms. If direct URLs are unavailable or browser CORS prevents extraction, upload a video obtained through an authorized download instead.

## Netlify

Import this repository into Netlify. Build command npm run build; Next.js integration detects the application. Set SITE_URL=https://vidframe.ui-layouts.com for production metadata. Optional X_BEARER_TOKEN stays server-side. No COBALT_API_URL or COBALT_API_KEY is required. Configure abuse prevention and quotas before exposing any credential-backed public API.

The Netlify API returns JSON. Video files are fetched by the browser, up to 200 MB, and frames are extracted locally with a 1,500 frame limit. Platform availability and media CORS are not guaranteed.

## Self-hosted media worker

The worker accepts supported YouTube, X, Facebook, TikTok, Reddit, and Bilibili video links. It prepares a browser-compatible MP4 up to 1080p and temporarily serves the file to VidFrame. Success depends on media availability and the source accepting requests from the worker host. Local uploads and direct media URLs also work when the worker is disabled.

Build the worker from the repository root.

```sh
docker build --load -f worker/Dockerfile -t vidframe-media-worker .
docker run --init --rm -p 8080:8080 --env-file worker.env --tmpfs /tmp:rw,size=2g vidframe-media-worker
```

Set these variables in the worker's environment (or an untracked `worker.env` for local Docker).

```dotenv
MEDIA_WORKER_TOKEN=<random-secret-at-least-32-characters>
VIDFRAME_ORIGIN=http://localhost:3000
```

For local Next.js development, set `MEDIA_WORKER_URL=http://localhost:8080` and `MEDIA_WORKER_TOKEN` in `.env.local`. For production, run one worker instance behind HTTPS with `VIDFRAME_ORIGIN=https://vidframe.ui-layouts.com`. Set `MEDIA_WORKER_URL` to its public HTTPS origin and set the matching token in Netlify. Keep the token server-side. Use bounded ephemeral storage and restrict worker network access to public internet destinations. Apply quotas or rate limits to the public Netlify import route for wider use.

The API accepts an authenticated `POST /v1/extract` with JSON containing `url` and `permission: true`. It responds with HTTP 202 and a job ID. Poll `GET /v1/jobs/{id}` until the state is `ready` or `failed`. For a ready result, fetch `GET /v1/jobs/{id}/video`. Treat the job URL as private. Successful jobs expire after five minutes and are lost if the worker restarts. The worker accepts two simultaneous extractions and retains at most eight jobs. `GET /healthz` checks process availability.

## Checks

npm test; npm run typecheck; npm run build. Fixture tests cover the resolver parser and redirect allowlist, not live imports.

Local file selection/drop automatically begins extraction using the configured interval and format. Reset clears the current session and cancels active imports or extraction; Extract remains available for re-extraction. The screenshot viewer adapts the shared layout animation pattern described at https://motion-primitives.com/docs/morphing-dialog using Motion and Base UI Dialog.

# vid-frame

Next.js App Router + strict TypeScript. Deploy frontend and API route together on Netlify; no separate Cobalt instance, yt-dlp, FFmpeg, or video storage.

## Development

Node.js 22+. Run npm install, npm run dev. Local files and direct HTTPS video URLs (CORS permitting) work without credentials. The import route attempts to resolve direct video links from publicly accessible page metadata for X, Facebook and YouTube. It does not bypass login, DRM, challenges, or signature restrictions. This is best-effort, not a full replacement for Cobalt. X API access is optional via X_BEARER_TOKEN for posts that expose media through the official API. YouTube's official API does not support arbitrary video downloads; use only authorized media and observe platform terms. If direct URLs are unavailable or browser CORS prevents extraction, upload a video obtained through an authorized download instead.

## Netlify

Import this repository into Netlify. Build command npm run build; Next.js integration detects the application. Set SITE_URL=https://vidframe.ui-layouts.com for production metadata. Optional X_BEARER_TOKEN stays server-side. No COBALT_API_URL or COBALT_API_KEY is required. Configure abuse prevention and quotas before exposing any credential-backed public API.

The API returns JSON, not video bytes. Video files are fetched by the browser, up to 200 MB, and frames are extracted locally with a 1,500 frame limit. Platform availability and media CORS are not guaranteed.

## Checks

npm test; npm run typecheck; npm run build. Fixture tests cover the resolver parser and redirect allowlist, not live imports.

Local file selection/drop automatically begins extraction using the configured interval and format. Reset clears the current session and cancels active imports or extraction; Extract remains available for re-extraction. The screenshot viewer adapts the shared layout animation pattern described at https://motion-primitives.com/docs/morphing-dialog using Motion and Base UI Dialog.

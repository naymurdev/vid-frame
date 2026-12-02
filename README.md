# vid-frame

Next.js App Router + strict TypeScript tool for extracting screenshots from local videos and supported video links.

## Development

Node.js 22+.

```sh
npm install
npm run dev
```

Local uploads and direct CORS-enabled HTTPS videos require no provider. For social links, copy .env.example to .env.local and configure a resolver. The Next.js route only returns JSON with a playable video URL; it does not download video bytes, use yt-dlp, or store files.

### X / Twitter
Set X_BEARER_TOKEN to a valid X developer API bearer token with post/media lookup access. API costs and rate limits may apply. The route uses the highest bitrate accessible MP4 from the official API. Alternatively configure Cobalt below.

### YouTube, Facebook and X
Set COBALT_API_URL to the HTTPS API endpoint of a Cobalt instance you operate or have explicit authorization to use, and COBALT_API_KEY to its assigned API key. See https://github.com/imputnet/cobalt/blob/main/docs/api.md. No public instance is hardcoded. YouTube video/Shorts and Facebook video/Reel/share links are recognized; availability depends on the provider. The integration requests video-only H.264 MP4 where supported and accepts redirect, tunnel or first video picker results. A provider may need its own hosting and may charge for bandwidth. Vercel only hosts vid-frame and the JSON route. Cobalt tunnel responses may transfer bytes through that provider, not Vercel. Use only media you have permission to download/process and comply with platform terms; YouTube's official Data API does not authorize general video downloads. No private or DRM bypass is supported.

Browser extraction requires the resolved host to allow cross-origin access. If CORS or network access fails, vid-frame offers an open/save link and manual upload. This is not automatic frame extraction in that case. Direct URL imports retain a 200 MB size limit, and frame extraction retains a 1,500 frame cap.

## Deploying
Set SITE_URL to the actual HTTPS production origin to enable indexing and canonical URLs. Add the resolver credentials as server-only environment variables and redeploy. ENABLE_X_IMPORT is no longer used. Keep provider keys private; configure provider quotas, Vercel Firewall/rate limiting and access control before public use. The per-process concurrency guard is not a distributed rate limiter.

```sh
npm test
npm run typecheck
npm run build
npm start
```

Frame-step mode remains timestamp sampling rather than exact codec decoding.

# vid-frame

A Next.js App Router + strict TypeScript tool for extracting screenshots from local videos and supported video links.

## Development

Use Node.js 22+.

```sh
npm install
npm run dev
```

Open http://localhost:3000. All local video extraction runs in the browser. Direct HTTPS video links require CORS permission from their host.

To enable public X/Twitter post imports locally, install yt-dlp on PATH and copy .env.example to .env.local, then set ENABLE_X_IMPORT=true. Restart Next.js. The Node.js route handles downloads; private posts, login bypass and DRM bypass are not supported. The route is disabled by default; before enabling it publicly, add authentication, request quotas, isolated workers, network egress restrictions and hosting-specific resource limits. The per-process concurrency guard is not a distributed rate limit. Only import media you have permission to use.

## SEO and deployment

Set SITE_URL to the final HTTPS origin at build time. Without it, the app deliberately emits noindex and blocks crawlers; canonical, sitemap entries and social image URLs are not fabricated. The page includes server-rendered metadata, a descriptive H1, explanatory content below the compact tool, a WebApplication JSON-LD record, a favicon, an Open Graph image, robots.txt and sitemap.xml.

```sh
npm run typecheck
npm run build
npm start
```

Frame-step sampling is timestamp-based, not exact codec decoding. Each batch is limited to 1,500 frames; remote files are limited to 200 MB. X import needs a Node.js environment with yt-dlp, writable temporary storage and sufficient execution time; static export alone does not support it.

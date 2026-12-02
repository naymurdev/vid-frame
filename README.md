# vid-frame

Extract screenshots from local videos and supported video URLs.

## Local development

Requires Node.js 22+ and npm. Install `yt-dlp` on PATH for public X/Twitter video imports.

```sh
npm install
npm run server
```

In another terminal:

```sh
npm run dev
```

Select an interval and output format, upload a video or import a public X post/direct HTTPS video URL, then browse and export screenshots. URL imports automatically start extraction. Direct URLs require CORS permission from the video host. The app uses timestamp-based sampling (not exact codec decoding), limits each batch to 1,500 frames, and limits link imports to 200 MB.

The import server is for local development only. Before public deployment add authentication, quotas, isolated workers and network egress controls. Only import media you have permission to use. No private posts, login bypass or DRM bypass are supported.

# Vidframe

Vidframe is a browser-based video frame extractor and storyboard maker from [UI Layouts](https://www.ui-layouts.com/). Drop in a video, pick a clip, and turn it into screenshots or a timestamped storyboard you can copy or download.

[Open Vidframe](https://vidframe.ui-layouts.com/)

## Features

- **Frames** — Select a clip range and extraction interval, then browse or search the results by timestamp. Download individual frames as PNG, JPEG, or WebP, or export a ZIP.
- **Storyboard** — Sample the selected clip at a custom interval, preview timestamped panels, and download the full storyboard as a single PNG.
- **Clipboard** — Copy an individual frame or the full storyboard as a PNG in browsers that support image clipboard writes.
- **Local processing** — Uploaded videos are processed in your browser. You can also drop in an image to open it in the viewer.

## Run locally

Requires Node.js 22 or later. Built with Next.js, React, TypeScript, Base UI, and Motion.

```sh
npm install
npm run dev
```

Open [localhost:3000](http://localhost:3000).

Video link import is disabled by default (`NEXT_PUBLIC_ENABLE_LINK_IMPORT=false`). The local-file workflow works with the default configuration.

## Deploy to Netlify

Import the repository into Netlify and use the checked-in `netlify.toml`. Set `SITE_URL` to your deployed HTTPS origin for site metadata.

## Checks

```sh
npm test
npm run typecheck
npm run build
```

## Author

Built by **Naymur Rahman**.

- [GitHub @naymurdev](https://github.com/naymurdev)
- [X @naymur_dev](https://x.com/naymur_dev)
- [LinkedIn](https://www.linkedin.com/in/naymur-rahman/)
- [Support my work on Buy Me a Coffee](https://buymeacoffee.com/naymurdev)

The frame viewer adapts the [Motion Primitives morphing dialog](https://motion-primitives.com/docs/morphing-dialog) pattern.

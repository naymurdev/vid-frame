import FrameExtractor from '../components/frame-extractor'
import { siteName, siteDescription, siteUrl } from '../lib/site'

export default function Page() {
  const origin = siteUrl()
  const linkImportEnabled = process.env.NEXT_PUBLIC_ENABLE_LINK_IMPORT === 'true'
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: siteName,
    description: siteDescription,
    applicationCategory: 'MultimediaApplication',
    operatingSystem: 'Any',
    browserRequirements: 'Requires a modern browser with video and canvas support',
    ...(origin ? {url: origin.href, '@id': origin.href + '#app'} : {}),
  }
  return <>
    <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify(schema).replace(/</g,'\\u003c')}}/>
    <FrameExtractor/>
    <section className="about" aria-labelledby="about-title">
      <h2 id="about-title">Extract images from video</h2>
      <p>Choose a video, select a time interval or frame step, and capture still images at the original video resolution. Browse screenshots by timestamp, preview them with arrow keys or swipe gestures, and export PNG, JPEG or WebP images individually or together as a ZIP.</p>
      <h3>How to capture screenshots from a video</h3>
      <p>Drop a supported video or click to browse files.{linkImportEnabled && ' You can also paste a video link.'} Choose the interval and image format in the bottom toolbar. Extraction starts automatically when a video is ready; use Extract to regenerate frames or Reset to start over.</p>
      <h3>Does vid-frame upload my videos?</h3>
      <p>Local video extraction runs in your browser. Frame-step mode samples timestamps and is not exact codec-level decoding.</p>
    </section>
  </>
}

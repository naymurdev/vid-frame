import FrameExtractor from '../components/frame-extractor'
import { siteName, siteDescription, siteUrl } from '../lib/site'

export default function Page() {
  const origin = siteUrl()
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
      <p>Drop a supported video or paste a direct HTTPS video link that permits browser access. Choose the interval and image format in the bottom toolbar. Extraction starts automatically when a video is ready; use Extract to regenerate frames or Reset to start over. X, YouTube and Facebook links can be imported when a public direct video URL is available and the video host permits browser access.</p>
      <h3>Does vid-frame upload my videos?</h3>
      <p>Local video extraction runs in your browser. Direct links are fetched by your browser; social links are resolved by the built-in API when possible and the browser retrieves the video directly from the returned URL. Frame-step mode samples timestamps and is not exact codec-level decoding.</p>
    </section>
  </>
}

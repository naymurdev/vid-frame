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
  </>
}

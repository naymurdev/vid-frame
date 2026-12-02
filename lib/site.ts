export const siteName = 'vid-frame'
export const siteTitle = 'Video Frame Extractor – Extract Screenshots from Video | vid-frame'
export const siteDescription = 'Extract high-quality screenshots from video files and supported video links. Choose a time interval, browse frames, and download PNG, JPEG, WebP or ZIP.'
export function siteUrl(): URL | undefined {
  const value = process.env.SITE_URL?.trim()
  if (!value) return undefined
  const url = new URL(value)
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw new Error('SITE_URL must be an HTTPS origin without a path.')
  return url
}

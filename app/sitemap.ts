import type { MetadataRoute } from 'next'
import { siteUrl } from '../lib/site'
export default function sitemap(): MetadataRoute.Sitemap {
  const origin = siteUrl()
  return origin ? [{url:origin.href}] : []
}

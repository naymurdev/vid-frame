import type { MetadataRoute } from 'next'
import { siteUrl } from '../lib/site'
export default function robots(): MetadataRoute.Robots {
  const origin = siteUrl()
  return { rules: { userAgent: '*', ...(origin ? {allow:'/',disallow:'/api/'} : {disallow:'/'}) }, ...(origin ? {sitemap:new URL('/sitemap.xml',origin).href} : {}) }
}

import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { siteName, siteTitle, siteDescription, siteUrl } from '../lib/site'
import '@fontsource-variable/inter'
import './globals.css'

const origin = siteUrl()
export const metadata: Metadata = {
  title: siteTitle,
  description: siteDescription,
  applicationName: siteName,
  ...(origin ? { metadataBase: origin, alternates: { canonical: '/' } } : {}),
  robots: { index: Boolean(origin), follow: Boolean(origin) },
  openGraph: { title: siteTitle, description: siteDescription, type: 'website', siteName, ...(origin ? { url: origin.href, images: ['/opengraph-image'] } : {}) },
  twitter: { card: origin ? 'summary_large_image' : 'summary', title: siteTitle, description: siteDescription, ...(origin ? {images:['/opengraph-image']} : {}) },
}
export default function RootLayout({children}: {children: ReactNode}) {
  return <html lang="en"><body>{children}</body></html>
}

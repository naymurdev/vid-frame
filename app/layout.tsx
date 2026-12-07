import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { siteName, siteTitle, siteDescription, siteUrl } from '../lib/site'
import '@fontsource-variable/inter'
import './globals.css'

const origin = siteUrl()
const socialTitle = 'Vidframe — Frames & storyboards'
const socialDescription = 'Extract frames for thumbnails and copy a storyboard from your video.'
const socialImage = {
  url: '/vidframe-og.png',
  width: 1200,
  height: 630,
  alt: 'Vidframe — Frames & storyboards. Pick a thumbnail. Copy a storyboard.',
}
export const metadata: Metadata = {
  title: siteTitle,
  description: siteDescription,
  applicationName: siteName,
  ...(origin ? { metadataBase: origin, alternates: { canonical: '/' } } : {}),
  robots: { index: Boolean(origin), follow: Boolean(origin) },
  openGraph: { title: socialTitle, description: socialDescription, type: 'website', siteName, ...(origin ? { url: origin.href, images: [socialImage] } : {}) },
  twitter: { card: origin ? 'summary_large_image' : 'summary', title: socialTitle, description: socialDescription, ...(origin ? {images:[socialImage]} : {}) },
}
export default function RootLayout({children}: {children: ReactNode}) {
  return <html lang="en"><body>{children}</body></html>
}

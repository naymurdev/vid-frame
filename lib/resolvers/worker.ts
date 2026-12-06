import { classifyVideoLink } from '../video-links'

export async function queueMediaImport(url: string): Promise<{statusUrl: string}> {
  const base = new URL(process.env.MEDIA_WORKER_URL!)
  const token = process.env.MEDIA_WORKER_TOKEN
  if (!token) throw new Error('Media worker configuration is incomplete.')
  const response = await fetch(new URL('/v1/extract', base), {
    method: 'POST',
    headers: {Authorization: 'Bearer ' + token, 'Content-Type': 'application/json'},
    body: JSON.stringify({url: classifyVideoLink(url).url, permission: true}),
    signal: AbortSignal.timeout(8000),
    redirect: 'error',
    cache: 'no-store',
  })
  if (response.status === 429) throw new Error('The media worker is busy. Try again shortly.')
  if (response.status !== 202) throw new Error('The media worker could not start the import.')
  const {id} = await response.json()
  if (typeof id !== 'string' || !/^[a-f0-9]{64}$/.test(id)) {
    throw new Error('The media worker returned an invalid job.')
  }
  return {statusUrl: new URL('/v1/jobs/' + id, base).href}
}

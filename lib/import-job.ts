export async function waitForMediaImport(statusUrl: string, parent: AbortSignal) {
  const signal = AbortSignal.any([parent, AbortSignal.timeout(145000)])
  const request = {credentials: 'omit', referrerPolicy: 'no-referrer', signal} as const
  while (!signal.aborted) {
    const response = await fetch(statusUrl, request)
    if (!response.ok) throw new Error('The media import is no longer available.')
    const job: {state?: string; error?: string} = await response.json()
    if (job.state === 'ready') return {url: statusUrl + '/video', filename: 'video.mp4'}
    if (job.state === 'failed') throw new Error(job.error || 'The source did not return a usable video.')
    if (job.state !== 'pending') throw new Error('The media worker returned an invalid status.')
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        signal.removeEventListener('abort', abort)
        resolve()
      }, 1500)
      function abort() {
        clearTimeout(timer)
        reject(signal.reason)
      }
      if (signal.aborted) abort()
      else signal.addEventListener('abort', abort, {once: true})
    })
  }
  throw signal.reason
}

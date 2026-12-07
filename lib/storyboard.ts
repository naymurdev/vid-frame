export async function sampleStoryboard(
  url: string, start: number, end: number, gap: number, signal: AbortSignal,
  seek: (video: HTMLVideoElement, time: number, signal: AbortSignal) => Promise<void>,
  onProgress: (done: number, total: number) => void,
) {
  const count = Math.ceil((end - start) / gap - 1e-9)
  if (!Number.isFinite(count) || count < 1) throw new Error('Choose a valid clip range.')
  if (count > 1500) throw new Error('Choose a larger gap or a shorter clip to keep the storyboard under 1,500 panels.')
  onProgress(0, count)
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  try {
    await new Promise<void>((resolve, reject) => {
      const complete = (error?: unknown) => {
        clearTimeout(timer)
        video.removeEventListener('loadeddata', ready)
        video.removeEventListener('error', fail)
        signal.removeEventListener('abort', abort)
        if (error) reject(error)
        else resolve()
      }
      const ready = () => complete()
      const fail = () => complete(new Error('Could not read video for the storyboard.'))
      const abort = () => complete(signal.reason)
      const timer = setTimeout(fail, 10000)
      signal.addEventListener('abort', abort, {once:true})
      video.addEventListener('loadeddata', ready, {once:true})
      video.addEventListener('error', fail, {once:true})
      if (signal.aborted) abort()
      else video.src = url
    })
    const canvas = document.createElement('canvas')
    const scale = Math.min(1, 960 / Math.max(video.videoWidth, video.videoHeight))
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale))
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Could not create the storyboard.')
    const frames = []
    for (let index = 0; index < count; index++) {
      signal.throwIfAborted()
      const time = start + index * gap
      await seek(video, time, signal)
      context.drawImage(video, 0, 0, canvas.width, canvas.height)
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(frame => {
        if (frame) resolve(frame)
        else reject(new Error('Could not capture a storyboard panel.'))
      }, 'image/jpeg', .88))
      frames.push({time, blob})
      if (!signal.aborted) onProgress(index + 1, count)
    }
    return frames
  } finally {
    video.removeAttribute('src')
    video.load()
  }
}

export async function renderStoryboard(frames: readonly {blob: Blob; label: string}[]): Promise<Blob> {
  if (!frames.length) throw new Error('Extract frames first.')
  const columns = Math.min(4, frames.length)
  const tileWidth = 384, tileHeight = 248, gap = 14, margin = 20
  const rows = Math.ceil(frames.length / columns)
  const canvas = document.createElement('canvas')
  const width = margin * 2 + columns * tileWidth + (columns - 1) * gap
  const height = margin * 2 + rows * tileHeight + (rows - 1) * gap
  const resolution = Math.min(1, 4096 / Math.max(width, height))
  canvas.width = Math.max(1, Math.round(width * resolution))
  canvas.height = Math.max(1, Math.round(height * resolution))
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Could not create the storyboard.')
  context.scale(resolution, resolution)
  context.fillStyle = '#f0efed'
  context.fillRect(0, 0, width, height)
  context.font = '600 16px system-ui'
  for (const [index, frame] of frames.entries()) {
    const x = margin + index % columns * (tileWidth + gap)
    const y = margin + Math.floor(index / columns) * (tileHeight + gap)
    const image = await createImageBitmap(frame.blob)
    try {
      const imageHeight = tileHeight - 32
      const scale = Math.min(tileWidth / image.width, imageHeight / image.height)
      const width = image.width * scale, height = image.height * scale
      context.fillStyle = '#222'
      context.fillRect(x, y, tileWidth, imageHeight)
      context.drawImage(image, x + (tileWidth-width)/2, y + (imageHeight-height)/2, width, height)
      context.fillStyle = '#fff'
      context.fillRect(x, y + imageHeight, tileWidth, 32)
      context.fillStyle = '#202020'
      context.fillText(String(index + 1).padStart(2, '0') + '  ·  ' + frame.label, x + 10, y + imageHeight + 22)
    } finally {
      image.close()
    }
  }
  return new Promise((resolve, reject) => canvas.toBlob(blob => {
    if (blob) resolve(blob)
    else reject(new Error('Could not encode the storyboard.'))
  }, 'image/png'))
}

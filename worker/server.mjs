import {spawn} from 'node:child_process'
import {randomBytes, timingSafeEqual} from 'node:crypto'
import {createReadStream} from 'node:fs'
import {mkdtemp, rm, stat} from 'node:fs/promises'
import {createServer} from 'node:http'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pipeline} from 'node:stream/promises'
import {classifyVideoLink} from '../lib/video-links.ts'

const token = process.env.MEDIA_WORKER_TOKEN
const origin = process.env.VIDFRAME_ORIGIN
if (!token || token.length < 32 || !origin || new URL(origin).origin !== origin) {
  throw new Error('Set MEDIA_WORKER_TOKEN (at least 32 characters) and VIDFRAME_ORIGIN.')
}

const maxBytes = 200 * 1024 * 1024
const jobs = new Map()
const extractors = {
  youtube: 'youtube', x: 'twitter', facebook: 'facebook,facebook:reel',
  tiktok: 'tiktok,vm\\.tiktok', reddit: 'reddit', bilibili: 'bilibili',
}
const childEnv = {...process.env}
delete childEnv.MEDIA_WORKER_TOKEN

function download(url, extractor, output) {
  return new Promise((resolve, reject) => {
    const grouped = process.platform !== 'win32'
    const child = spawn('python', ['-m', 'yt_dlp', '--ignore-config', '--no-cache-dir', '--no-playlist',
      '--use-extractors', extractor, '--js-runtimes', 'node', '--socket-timeout', '10',
      '--retries', '1', '--fragment-retries', '1', '--max-filesize', String(maxBytes),
      '--match-filter', '!is_live & !was_live & availability =? public',
      '-f', "bv[height<=?1080][ext=mp4][vcodec~='^(avc1|h264)']+ba[ext=m4a]/b[height<=?1080][ext=mp4][vcodec~='^(avc1|h264)']",
      '--merge-output-format', 'mp4', '--output', output, '--', url],
    {env: childEnv, stdio: 'ignore', detached: grouped, windowsHide: true})
    const timeout = setTimeout(() => {
      try {
        if (grouped) process.kill(-child.pid, 'SIGKILL')
        else child.kill('SIGKILL')
      } catch {}
    }, 115000)
    child.once('error', error => {
      clearTimeout(timeout)
      reject(error)
    })
    child.once('close', code => {
      clearTimeout(timeout)
      if (code === 0) resolve()
      else reject(new Error('Extraction failed.'))
    })
  })
}

async function prepare(job, url, extractor) {
  try {
    job.directory = await mkdtemp(join(tmpdir(), 'vidframe-'))
    job.file = join(job.directory, 'video.mp4')
    await download(url, extractor, job.file)
    const {size} = await stat(job.file)
    if (!size || size > maxBytes) throw new Error('Invalid media size.')
    job.size = size
    job.state = 'ready'
  } catch {
    if (job.directory) await rm(job.directory, {recursive: true, force: true}).catch(() => {})
    job.error = 'Could not prepare a public MP4 under 200 MB. The source may restrict access or the import may have timed out.'
    job.state = 'failed'
  }
  job.expires = Date.now() + (job.state === 'ready' ? 300000 : 60000)
}

async function sweep() {
  for (const [id, job] of jobs) {
    if (job.expires <= Date.now() && !job.readers && !job.cleaning) {
      job.cleaning = true
      try {
        if (job.directory) await rm(job.directory, {recursive: true, force: true})
        jobs.delete(id)
      } catch {
        job.cleaning = false
      }
    }
  }
}
setInterval(() => void sweep(), 15000).unref()

function authorized(header) {
  const actual = Buffer.from(header || '')
  const expected = Buffer.from('Bearer ' + token)
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}

async function input(request) {
  if (!request.headers['content-type']?.startsWith('application/json')) throw new Error()
  const chunks = []
  let size = 0
  for await (const chunk of request.iterator({destroyOnReturn: false})) {
    size += chunk.length
    if (size > 8192) throw new Error()
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

async function handle(request, response) {
  response.setHeader('Cache-Control', 'no-store')
  response.setHeader('Referrer-Policy', 'no-referrer')
  response.setHeader('X-Content-Type-Options', 'nosniff')
  response.setHeader('Access-Control-Allow-Origin', origin)
  const json = (status, data) => {
    response.writeHead(status, {'Content-Type': 'application/json'})
    response.end(JSON.stringify(data))
  }
  if (request.method === 'GET' && request.url === '/healthz') return json(200, {ok: true})

  if (request.method === 'POST' && request.url === '/v1/extract') {
    if (!authorized(request.headers.authorization)) return json(401, {error: 'Unauthorized.'})
    let link
    try {
      const data = await input(request)
      if (data.permission !== true) throw new Error()
      link = classifyVideoLink(data.url)
      if (!Object.hasOwn(extractors, link.platform)) throw new Error()
    } catch {
      return json(400, {error: 'Provide a supported platform video URL and confirm permission.'})
    }
    await sweep()
    if (jobs.size >= 8 || [...jobs.values()].filter(job => job.state === 'pending').length >= 2) {
      return json(429, {error: 'The media worker is busy.'})
    }
    const id = randomBytes(32).toString('hex')
    const job = {state: 'pending', readers: 0, expires: Infinity}
    jobs.set(id, job)
    void prepare(job, link.url, extractors[link.platform])
    return json(202, {id, state: job.state})
  }

  const match = request.url?.match(/^\/v1\/jobs\/([a-f0-9]{64})(\/video)?$/)
  const job = match && jobs.get(match[1])
  if (request.method !== 'GET' || !job || job.expires <= Date.now()) {
    return json(404, {error: 'Job not found.'})
  }
  if (!match[2]) return json(200, {state: job.state, error: job.error})
  if (job.state !== 'ready') return json(409, {error: 'Video is not ready.'})

  job.readers++
  try {
    response.writeHead(200, {'Content-Type': 'video/mp4', 'Content-Length': job.size,
      'Content-Disposition': 'attachment; filename="video.mp4"'})
    await pipeline(createReadStream(job.file), response)
  } finally {
    job.readers--
  }
}

const server = createServer({requestTimeout: 10000, headersTimeout: 5000}, (request, response) => {
  void handle(request, response).catch(() => {
    if (response.headersSent) response.destroy()
    else {
      response.writeHead(500, {'Content-Type': 'application/json'})
      response.end(JSON.stringify({error: 'The media worker encountered an error.'}))
    }
  })
})
server.setTimeout(30000)
server.listen(Number(process.env.PORT || 8080), '0.0.0.0')

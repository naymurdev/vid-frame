import { spawn } from 'node:child_process'
import { mkdtemp, readdir, stat, rm } from 'node:fs/promises'
import { createReadStream } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
const LIMIT = 200 * 1024 * 1024
let active = false
function canonicalPost(raw: unknown): string {
  if (typeof raw !== 'string') throw new Error('Expected a video URL.')
  const u = new URL(raw)
  if (u.protocol !== 'https:' || u.username || u.password || u.port || !['x.com','www.x.com','twitter.com','www.twitter.com','mobile.twitter.com'].includes(u.hostname)) throw new Error('Use a public HTTPS X/Twitter post link.')
  const match = u.pathname.match(/^\/(?:[A-Za-z0-9_]{1,30}\/status|i\/web\/status)\/(\d{1,25})(?:\/video\/\d+)?\/?$/)
  if (!match) throw new Error('Paste an X/Twitter post URL containing /status/.')
  return 'https://x.com/i/web/status/' + match[1]
}
function download(url: string, dir: string, signal: AbortSignal): Promise<void> {
  return new Promise((resolve,reject) => {
    const child = spawn('yt-dlp',['--ignore-config','--no-playlist','--playlist-items','1','--use-extractors','Twitter','--no-progress','--no-warnings','--socket-timeout','15','--retries','1','--fragment-retries','1','--max-filesize','200M','--limit-rate','8M','-f','best[ext=mp4][vcodec^=avc1]/bestvideo[ext=mp4][vcodec^=avc1]','-o',join(dir,'video.%(ext)s'),'--',url],{stdio:['ignore','ignore','ignore'],signal})
    const timer = setTimeout(()=>child.kill('SIGKILL'),120000)
    const guard = setInterval(async()=>{try{const names=await readdir(dir);const sizes=await Promise.all(names.map(n=>stat(join(dir,n)).then(s=>s.size).catch(()=>0)));if(sizes.reduce((a,b)=>a+b,0)>LIMIT)child.kill('SIGKILL')}catch{}},500)
    const cleanup=()=>{clearTimeout(timer);clearInterval(guard)}
    child.once('error',(e: NodeJS.ErrnoException)=>{cleanup();reject(new Error(e.code==='ENOENT'?'Install yt-dlp on the server first.':'Video import was interrupted.'))})
    child.once('close',code=>{cleanup();if(code===0)resolve();else reject(new Error('Could not download this public video. It may be unavailable, restricted, too large or unsupported.'))})
  })
}
const fail = (status:number,error:string) => Response.json({error},{status,headers:{'Cache-Control':'no-store'}})
export async function POST(request: Request) {
  if(process.env.ENABLE_X_IMPORT !== 'true') return fail(503,'X video import is disabled on this server.')
  if(request.headers.get('sec-fetch-site')==='cross-site')return fail(403,'Cross-site import denied.')
  if(!request.headers.get('content-type')?.startsWith('application/json'))return fail(415,'Expected JSON.')
  if(active)return fail(429,'Another import is in progress.')
  active=true
  let dir: string | undefined
  let streaming=false
  const cleanup=async()=>{if(dir)await rm(dir,{recursive:true,force:true}).catch(()=>{});active=false}
  try {
    const reader=request.body?.getReader()
    if(!reader)return fail(400,'Expected a URL.')
    let bytes=0;let body='';const decoder=new TextDecoder()
    try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>4096)return fail(413,'URL too long.');body+=decoder.decode(value,{stream:true})}body+=decoder.decode()}finally{await reader.cancel().catch(()=>{})}
    let url:string
    try{url=canonicalPost(JSON.parse(body).url)}catch{return fail(400,'Use a valid public X/Twitter post URL.')}
    dir=await mkdtemp(join(tmpdir(),'vid-frame-'))
    await download(url,dir,request.signal)
    const path=join(dir,'video.mp4');const info=await stat(path).catch(()=>null)
    if(!info||!info.size||info.size>LIMIT)return fail(422,'No compatible MP4 under 200 MB was found.')
    const file=createReadStream(path)
    file.once('close',()=>{void cleanup()})
    if(request.signal.aborted){file.destroy();return fail(499,'Import cancelled.')}
    const abort=()=>file.destroy()
    request.signal.addEventListener('abort',abort,{once:true})
    file.once('close',()=>request.signal.removeEventListener('abort',abort))
    const stream=Readable.toWeb(file) as ReadableStream<Uint8Array>
    const response=new Response(stream,{headers:{'Content-Type':'video/mp4','Content-Length':String(info.size),'Cache-Control':'no-store','Content-Disposition':'attachment; filename="x-video.mp4"'}})
    streaming=true
    return response
  }catch(e){return fail(422,e instanceof Error?e.message:'Import failed.')}
  finally{if(!streaming)await cleanup()}
}

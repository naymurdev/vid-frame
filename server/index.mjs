import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { mkdtemp, readdir, stat, rm } from 'node:fs/promises'
import { createReadStream } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'

const LIMIT = 200 * 1024 * 1024
let active = false
export function canonicalPost(raw) {
  const u = new URL(raw)
  if (u.protocol !== 'https:' || u.username || u.password || u.port || !['x.com','www.x.com','twitter.com','www.twitter.com','mobile.twitter.com'].includes(u.hostname)) throw new Error('Use a public HTTPS X/Twitter post link.')
  const match = u.pathname.match(/^\/(?:[A-Za-z0-9_]{1,30}\/status|i\/web\/status)\/(\d{1,25})(?:\/video\/\d+)?\/?$/)
  if (!match) throw new Error('Paste an X/Twitter post URL containing /status/.')
  return 'https://x.com/i/web/status/' + match[1]
}
function download(url, dir, signal) {
  return new Promise((resolve, reject) => {
    const child = spawn('yt-dlp', ['--ignore-config','--no-playlist','--playlist-items','1','--use-extractors','Twitter','--no-progress','--no-warnings','--socket-timeout','15','--retries','1','--fragment-retries','1','--max-filesize','200M','--limit-rate','8M','-f','best[ext=mp4][vcodec^=avc1]/bestvideo[ext=mp4][vcodec^=avc1]','-o',join(dir,'video.%(ext)s'),'--',url], {stdio:['ignore','ignore','pipe'], signal})
    let stderr=''; child.stderr.on('data', b => {stderr=(stderr+b).slice(-4000)})
    const timer=setTimeout(()=>child.kill('SIGKILL'),120000)
    const guard=setInterval(async()=>{try{const names=await readdir(dir);const sizes=await Promise.all(names.map(n=>stat(join(dir,n)).then(s=>s.size).catch(()=>0)));if(sizes.reduce((a,b)=>a+b,0)>LIMIT)child.kill('SIGKILL')}catch{}},500)
    child.once('error', e=>{clearTimeout(timer);clearInterval(guard);reject(new Error(e.code==='ENOENT'?'Install yt-dlp on the server first.':'Video import was interrupted.'))})
    child.once('close', code=>{clearTimeout(timer);clearInterval(guard);if(code===0)resolve();else{if(stderr)console.warn(stderr);reject(new Error('Could not download this public video. It may be unavailable, restricted, too large, or unsupported.'))}})
  })
}
const server=createServer(async(req,res)=>{
  const fail=(status,message)=>{if(!res.headersSent&&!res.destroyed){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({error:message}))}}
  if(req.method!=='POST'||req.url!=='/api/import')return fail(404,'Not found')
  if(req.headers['sec-fetch-site']==='cross-site')return fail(403,'Cross-site import denied.')
  if(!String(req.headers['content-type']).startsWith('application/json'))return fail(415,'Expected JSON')
  if(active)return fail(429,'Another import is in progress.')
  active=true; let dir; const controller=new AbortController(); res.on('close',()=>controller.abort())
  try{
    let body='';for await(const chunk of req){body+=chunk;if(body.length>4096)return fail(413,'URL too long')}
    let url;try{url=canonicalPost(JSON.parse(body).url)}catch(e){return fail(400,e.message)}
    dir=await mkdtemp(join(tmpdir(),'vid-frame-'))
    await download(url,dir,controller.signal)
    const file=join(dir,'video.mp4');const info=await stat(file).catch(()=>null)
    if(!info||!info.size||info.size>LIMIT)return fail(422,'No compatible MP4 under 200 MB was found.')
    res.writeHead(200,{'Content-Type':'video/mp4','Content-Length':info.size,'Cache-Control':'no-store','Content-Disposition':'attachment; filename="x-video.mp4"'})
    await pipeline(createReadStream(file),res)
  }catch(e){fail(422,e.message)}finally{if(dir)await rm(dir,{recursive:true,force:true}).catch(()=>{});active=false}
})
server.requestTimeout=150000
server.listen(Number(process.env.PORT||8787),'127.0.0.1',()=>console.log('vid-frame import API on http://127.0.0.1:'+ (process.env.PORT||8787)))

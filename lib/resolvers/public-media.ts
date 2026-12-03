import type { Platform, ResolvedVideo } from '../video-links.ts'

type Social = Exclude<Platform,'direct'>
const record = (v:unknown):Record<string,unknown> => v && typeof v==='object' && !Array.isArray(v) ? v as Record<string,unknown> : {}
const list = (v:unknown):unknown[] => Array.isArray(v)?v:[]
const domain = (host:string,root:string) => host===root || host.endsWith('.'+root)
export function allowedPage(platform:Social,url:URL):boolean {
  if(url.protocol!=='https:' || url.username || url.password || url.port)return false
  if(platform==='x')return ['x.com','www.x.com','twitter.com','www.twitter.com','mobile.twitter.com'].includes(url.hostname)
  if(platform==='youtube')return ['www.youtube.com','youtube.com','m.youtube.com'].includes(url.hostname)
  return ['facebook.com','www.facebook.com','m.facebook.com','web.facebook.com','fb.watch','www.fb.watch','fb.com'].includes(url.hostname)
}
function media(platform:Social,value:unknown):ResolvedVideo|undefined {
  if(typeof value!=='string'||value.length>16000)return
  try{
    const u=new URL(value)
    if(u.protocol!=='https:'||u.username||u.password||u.port)return
    const valid=platform==='x'?u.hostname==='video.twimg.com':platform==='facebook'?domain(u.hostname,'fbcdn.net'):domain(u.hostname,'googlevideo.com')
    if(!valid)return
    return {url:u.href,filename:platform+'-video.mp4'}
  }catch{return}
}
function decodeEntities(value:string):string {
  return value.replace(/&(?:amp|quot|apos|lt|gt|#39|#x[0-9a-f]+|#\d+);/gi,entity=>{
    const lower=entity.toLowerCase()
    const named:Record<string,string>={'&amp;':'&','&quot;':'"','&apos;':"'",'&#39;':"'",'&lt;':'<','&gt;':'>'}
    if(named[lower])return named[lower]
    const n=lower.startsWith('&#x')?parseInt(lower.slice(3,-1),16):parseInt(lower.slice(2,-1),10)
    return Number.isInteger(n)&&n>=0&&n<=0x10ffff?String.fromCodePoint(n):entity
  })
}
function publicMeta(platform:Social,html:string):ResolvedVideo|undefined {
  for(const match of html.matchAll(/<meta\b[^>]*>/gi)){
    const attrs=new Map<string,string>()
    for(const a of match[0].matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)){
      attrs.set(a[1].toLowerCase(),decodeEntities(a[2]??a[3]??a[4]??''))
    }
    const key=(attrs.get('property')||attrs.get('name')||'').toLowerCase()
    if(!['og:video:secure_url','og:video:url','og:video','twitter:player:stream'].includes(key))continue
    const result=media(platform,attrs.get('content'))
    if(result && new URL(result.url).pathname.toLowerCase().endsWith('.mp4'))return result
  }
}
// Only accept direct URLs already present in public data. No authentication,
// signature deciphering, challenge solving or access-control workarounds.
export function parseFacebookPage(html:string):ResolvedVideo|undefined {
  for(const field of ['browser_native_hd_url','browser_native_sd_url']){
    const pattern=new RegExp('"'+field+'"\\s*:\\s*("(?:[^"\\\\]|\\\\.)*")','g')
    for(const entry of html.matchAll(pattern)){
      try{const result=media('facebook',JSON.parse(entry[1]));if(result)return result}catch{}
    }
  }
  return publicMeta('facebook',html)
}
function jsonAfter(html:string,marker:string):unknown {
  const index=html.indexOf(marker)
  if(index<0)return undefined
  const start=html.indexOf('{',index+marker.length)
  if(start<0||start-index>100)return undefined
  let depth=0,inString=false,escaped=false
  for(let i=start;i<html.length;i++){
    const ch=html[i]
    if(inString){if(escaped)escaped=false;else if(ch==='\\')escaped=true;else if(ch==='"')inString=false;continue}
    if(ch==='"'){inString=true;continue}
    if(ch==='{')depth++
    if(ch==='}'&&--depth===0){try{return JSON.parse(html.slice(start,i+1))}catch{return undefined}}
  }
}
export function parseYouTubePage(html:string,id:string):ResolvedVideo|undefined {
  const data=record(jsonAfter(html,'ytInitialPlayerResponse =')??jsonAfter(html,'ytInitialPlayerResponse='))
  if(record(data.playabilityStatus).status!=='OK')return
  const details=record(data.videoDetails)
  if(details.videoId!==id||details.isLiveContent===true||details.isPrivate===true)return
  const stream=record(data.streamingData)
  const formats=[...list(stream.formats),...list(stream.adaptiveFormats)].map(record)
    .filter(f=>typeof f.mimeType==='string'&&f.mimeType.startsWith('video/mp4')&&typeof f.url==='string'&&!f.drmFamilies&&!f.licenseInfos&&!f.signatureCipher&&!f.cipher)
    .sort((a,b)=>(Number(b.height)||0)-(Number(a.height)||0)||(Number(b.bitrate)||0)-(Number(a.bitrate)||0))
  for(const format of formats){const result=media('youtube',format.url);if(result)return result}
}
export function parseXPage(html:string):ResolvedVideo|undefined {return publicMeta('x',html)}

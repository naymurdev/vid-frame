export type Platform = 'x' | 'youtube' | 'facebook' | 'tiktok' | 'reddit' | 'bilibili' | 'direct'
export type VideoLink = {platform:Platform;url:string;id?:string}
const xHosts=new Set(['x.com','www.x.com','twitter.com','www.twitter.com','mobile.twitter.com'])
const youtubeHosts=new Set(['youtube.com','www.youtube.com','m.youtube.com','music.youtube.com','youtu.be'])
const fbHosts=new Set(['facebook.com','www.facebook.com','m.facebook.com','web.facebook.com','fb.watch','www.fb.watch','fb.com'])
export function httpsUrl(raw:unknown):URL {
  if(typeof raw!=='string'||raw.length>4096)throw new Error('Paste a valid HTTPS video URL.')
  let url:URL
  try{url=new URL(raw.trim())}catch{throw new Error('Paste a valid HTTPS video URL.')}
  if(url.protocol!=='https:'||url.username||url.password||url.port)throw new Error('Use an HTTPS video URL without credentials or a custom port.')
  return url
}
export function classifyVideoLink(raw:unknown):VideoLink {
  const u=httpsUrl(raw)
  if(xHosts.has(u.hostname)){
    const id=u.pathname.match(/^\/(?:[A-Za-z0-9_]{1,30}\/status|i\/web\/status|i\/status)\/(\d{1,25})(?:\/video\/\d+)?\/?$/)?.[1]
    if(!id)throw new Error('Paste an X post URL containing a status ID.')
    return {platform:'x',url:'https://x.com/i/web/status/'+id,id}
  }
  if(youtubeHosts.has(u.hostname)){
    const id=u.hostname==='youtu.be'?u.pathname.split('/')[1]:u.pathname==='/watch'?u.searchParams.get('v'):u.pathname.match(/^\/(?:shorts|live|embed)\/([^/]+)\/?$/)?.[1]
    if(!id||!/^[-\w]{11}$/.test(id))throw new Error('Paste a YouTube video or Shorts link, not a channel or playlist.')
    return {platform:'youtube',url:'https://www.youtube.com/watch?v='+id,id}
  }
  if(fbHosts.has(u.hostname)){
    const short=u.hostname==='fb.watch'||u.hostname==='www.fb.watch'
    const id=u.searchParams.get('v')||u.pathname.match(/\/(?:videos|reel|reels)\/(\d+)\/?$/)?.[1]
    const shared=/^\/share\/(?:v|r)\/[A-Za-z0-9_-]+\/?$/.test(u.pathname)
    if(!(id&&/^\d{1,30}$/.test(id))&&!shared&&!(short&&/^\/[A-Za-z0-9_-]+\/?$/.test(u.pathname)))throw new Error('Paste a Facebook video, Reel or video share link.')
    if(id&&/^\d{1,30}$/.test(id))return {platform:'facebook',url:u.pathname.includes('/reel/')?'https://www.facebook.com/reel/'+id:'https://www.facebook.com/watch/?v='+id,id}
    return {platform:'facebook',url:'https://'+u.hostname+u.pathname}
  }
  const postPatterns = {
    tiktok: /^(?:(?:www\.)?tiktok\.com\/@[\w.-]+\/video\/\d+|(?:vm|vt)\.tiktok\.com\/[\w-]+)\/?$/i,
    reddit: /^(?:www\.|old\.)?reddit\.com\/r\/[\w]+\/comments\/[\w]+(?:\/[\w-]+)?\/?$/i,
    bilibili: /^(?:www\.|m\.)?bilibili\.com\/video\/(?:BV[\w]+|av\d+)\/?$/i,
  } as const
  for (const platform of ['tiktok', 'reddit', 'bilibili'] as const) {
    if (postPatterns[platform].test(u.hostname + u.pathname)) {
      return {platform, url: u.origin + u.pathname}
    }
  }
  u.hash=''
  return {platform:'direct',url:u.href}
}
export type ResolvedVideo={url:string;filename:string}
function record(value:unknown):Record<string,unknown>{return value!==null&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{}}
function output(raw:unknown,filename:unknown):ResolvedVideo {
  const url=httpsUrl(raw)
  const name=typeof filename==='string'?filename.split(/[\\/]/).pop()?.replace(/[\x00-\x1f\x7f]/g,'').slice(0,180):undefined
  return {url:url.href,filename:name&&/\.(mp4|webm|mov|m4v|ogv)$/i.test(name)?name:'video.mp4'}
}
export function parseX(value:unknown):ResolvedVideo{
  const includes=record(record(value).includes)
  const items=Array.isArray(includes.media)?includes.media.map(record):[]
  const variants=items.filter(m=>m.type==='video'||m.type==='animated_gif').flatMap(m=>Array.isArray(m.variants)?m.variants.map(record):[])
  const mp4=variants.filter(v=>v.content_type==='video/mp4'&&typeof v.url==='string').sort((a,b)=>(Number(b.bit_rate)||0)-(Number(a.bit_rate)||0))
  for(const item of mp4){try{const video=output(item.url,'x-video.mp4');if(new URL(video.url).hostname==='video.twimg.com')return video}catch{}}
  throw new Error('No accessible MP4 video was found in this X post.')
}

import type { VideoLink, ResolvedVideo } from '../video-links'
import { parseX } from '../video-links'
import { allowedPage, parseFacebookPage, parseYouTubePage, parseXPage } from './public-media'
const MAX_PAGE=5*1024*1024
export async function resolvePublic(link:VideoLink):Promise<ResolvedVideo>{
  if(link.platform==='direct')throw new Error('Direct videos are imported in the browser.')
  if(link.platform!=='x'&&link.platform!=='youtube'&&link.platform!=='facebook'){
    throw new Error('The media worker is required for this platform.')
  }
  const platform=link.platform
  const signal=AbortSignal.timeout(18000)
  let url=new URL(link.url)
  for(let i=0;i<5;i++){
    if(!allowedPage(platform,url))throw new Error('The video page redirected outside the supported platform.')
    const response=await fetch(url,{headers:{Accept:'text/html,application/xhtml+xml','Accept-Language':'en-US,en;q=0.8'},redirect:'manual',cache:'no-store',signal})
    if([301,302,303,307,308].includes(response.status)){
      const next=response.headers.get('location')
      await response.body?.cancel()
      if(!next)throw new Error('The platform returned an incomplete redirect.')
      url=new URL(next,url);continue
    }
    if(!response.ok){await response.body?.cancel();throw new Error('The platform did not expose a public video page (HTTP '+response.status+').')}
    if(!response.headers.get('content-type')?.includes('text/html')){await response.body?.cancel();throw new Error('Expected a public video page.')}
    if(!response.body)throw new Error('The platform returned an empty page.')
    const reader=response.body.getReader(),decoder=new TextDecoder()
    let html='',size=0
    try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_PAGE)throw new Error('The platform page is too large.');html+=decoder.decode(value,{stream:true})}html+=decoder.decode()}
    finally{await reader.cancel().catch(()=>{})}
    const result=platform==='facebook'?parseFacebookPage(html):platform==='youtube'?parseYouTubePage(html,link.id||''):parseXPage(html)
    if(result)return result
    if(platform==='youtube')throw new Error('YouTube did not expose a directly accessible MP4. For your own video, download it from YouTube Studio and upload it here.')
    if(platform==='x')throw new Error('X did not expose a directly accessible MP4. Configure authorized X API access or upload the original video.')
    throw new Error('Facebook did not expose a directly accessible public MP4. Upload the original video instead.')
  }
  throw new Error('Too many platform redirects.')
}
export async function resolveVideo(link:VideoLink):Promise<ResolvedVideo>{
  const token=process.env.X_BEARER_TOKEN?.trim()
  if(link.platform==='x'&&token){
    const endpoint=new URL('https://api.x.com/2/tweets/'+link.id)
    endpoint.searchParams.set('expansions','attachments.media_keys')
    endpoint.searchParams.set('media.fields','type,variants')
    const response=await fetch(endpoint,{headers:{Authorization:'Bearer '+token,Accept:'application/json'},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)})
    if(!response.ok)throw new Error('X API could not resolve this post (HTTP '+response.status+'). Check access, quota and public availability.')
    return parseX(await response.json())
  }
  return resolvePublic(link)
}

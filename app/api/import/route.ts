import { classifyVideoLink, httpsUrl, parseCobalt, parseX, type VideoLink } from '../../../lib/video-links'
export const runtime='nodejs'
export const dynamic='force-dynamic'
const headers={'Cache-Control':'no-store'}
const fail=(status:number,error:string)=>Response.json({error},{status,headers})
let inFlight=0
async function readBody(request:Request):Promise<unknown>{
  const reader=request.body?.getReader()
  if(!reader)throw new Error('Missing request body.')
  const decoder=new TextDecoder();let size=0,body=''
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>8192)throw new Error('Request too large.');body+=decoder.decode(value,{stream:true})}body+=decoder.decode();return JSON.parse(body)}
  finally{await reader.cancel().catch(()=>{})}
}
async function resolveX(link:VideoLink,token:string){
  const endpoint=new URL('https://api.x.com/2/tweets/'+link.id)
  endpoint.searchParams.set('expansions','attachments.media_keys')
  endpoint.searchParams.set('media.fields','type,variants')
  const response=await fetch(endpoint,{headers:{Authorization:'Bearer '+token,Accept:'application/json'},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)})
  if(!response.ok)throw new Error('X API could not resolve this post (HTTP '+response.status+'). Check access, quota and public availability.')
  return parseX(await response.json())
}
async function resolveCobalt(link:VideoLink,endpoint:string,key:string){
  const url=httpsUrl(endpoint)
  const response=await fetch(url,{method:'POST',headers:{Accept:'application/json','Content-Type':'application/json',Authorization:'Api-Key '+key},body:JSON.stringify({url:link.url,downloadMode:'mute',videoQuality:'1080',youtubeVideoCodec:'h264',youtubeVideoContainer:'mp4',convertGif:false,localProcessing:'disabled',alwaysProxy:false}),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000)})
  if(!response.ok)throw new Error('Video provider returned HTTP '+response.status+'. Check provider configuration, quota and link availability.')
  return parseCobalt(await response.json())
}
export async function POST(request:Request){
  if(request.headers.get('sec-fetch-site')==='cross-site')return fail(403,'Cross-site imports are denied.')
  if(!request.headers.get('content-type')?.startsWith('application/json'))return fail(415,'Expected JSON.')
  let link:VideoLink
  try{
    const data=await readBody(request) as {url?:unknown;permission?:unknown}|null
    if(data?.permission!==true)return fail(400,'Confirm permission to use this video.')
    link=classifyVideoLink(data.url)
    if(link.platform==='direct')return fail(400,'Direct video URLs are imported in the browser.')
  }catch(e){return fail(400,e instanceof Error?e.message:'Invalid video link.')}
  const endpoint=process.env.COBALT_API_URL?.trim()
  const key=process.env.COBALT_API_KEY?.trim()
  const xToken=process.env.X_BEARER_TOKEN?.trim()
  const useX=link.platform==='x'&&Boolean(xToken)
  if(!useX&&(!endpoint||!key))return fail(503,'This platform needs a configured video resolver. Use a direct video URL or upload a saved video.')
  if(inFlight>=4)return fail(429,'Too many imports. Try again shortly.')
  inFlight++
  try{
    const result=useX&&xToken?await resolveX(link,xToken):await resolveCobalt(link,endpoint!,key!)
    return Response.json(result,{headers})
  }catch(e){
    const detail=e instanceof Error?e.message:'Video import failed.'
    return fail(422,/^Video provider returned HTTP |^X API could not resolve |^No accessible MP4 |^The provider did not return/.test(detail)?detail:'Unable to resolve this video. Check your provider configuration or upload the original video.')
  }finally{inFlight--}
}

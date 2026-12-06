import { classifyVideoLink, type VideoLink } from '../../../lib/video-links'
import { resolveVideo } from '../../../lib/resolvers/server'
import { queueMediaImport } from '../../../lib/resolvers/worker'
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
  if(inFlight>=4)return fail(429,'Too many imports. Try again shortly.')
  inFlight++
  try{
    if(process.env.MEDIA_WORKER_URL){
      return Response.json(await queueMediaImport(link.url),{status:202,headers})
    }
    const result=await resolveVideo(link)
    return Response.json(result,{headers})
  }catch(e){
    const detail=e instanceof Error?e.message:'Video import failed.'
    return fail(422,/^(X API could not resolve|No accessible MP4|The media worker |Media worker configuration |The platform |The video page |Expected a public|Too many platform|YouTube did not expose|X did not expose|Facebook did not expose)/.test(detail)?detail:'Unable to resolve this video. The platform may have blocked access; upload the original video instead.')
  }finally{inFlight--}
}

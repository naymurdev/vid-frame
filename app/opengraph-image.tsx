import { ImageResponse } from 'next/og'
export const size = {width:1200,height:630}
export const contentType = 'image/png'
export const alt = 'vid-frame — Video frame extractor'
export default function Image() {
  return new ImageResponse(<div style={{display:'flex',flexDirection:'column',justifyContent:'center',alignItems:'center',width:'100%',height:'100%',background:'#f7f7f7',color:'#222',fontFamily:'sans-serif',gap:24}}><div style={{display:'flex',borderRadius:30,background:'#222',color:'#fff',padding:24,fontSize:48}}>◫</div><div style={{fontSize:80,fontWeight:600,letterSpacing:-4}}>vid-frame</div><div style={{fontSize:32,color:'#666'}}>Extract screenshots from video.</div></div>,size)
}

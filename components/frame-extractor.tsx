'use client'

import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Dialog } from '@base-ui/react/dialog'
import { motion, MotionConfig } from 'motion/react'
import { ComposerSelect, intervalOptions, formatOptions } from './composer-select'
import type { ButtonHTMLAttributes } from 'react'

type Frame = { id: number; label: string; blob: Blob; url: string; name: string }
type Source = { url: string; name: string }
type VideoMeta = { duration: number; width: number; height: number }
type Progress = { done: number; total: number }
const message = (e: unknown) => e instanceof Error ? e.message : 'Something went wrong.'
import JSZip from 'jszip'
import { classifyVideoLink } from '../lib/video-links'

const MAX_FRAMES = 1500
const linkImportEnabled = process.env.NEXT_PUBLIC_ENABLE_LINK_IMPORT === 'true'
const MAX_BYTES = 200 * 1024 * 1024
function stamp(t: number) {
  const ms = Math.max(0, Math.round(t * 1000))
  return [Math.floor(ms / 60000), Math.floor(ms % 60000 / 1000)].map(n => String(n).padStart(2,'0')).join(':') + '.' + String(ms % 1000).padStart(3,'0')
}
function extension(blob: Blob) { return blob.type === 'image/jpeg' ? 'jpg' : blob.type === 'image/webp' ? 'webp' : 'png' }
function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = name
  document.body.append(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 3000)
}
async function clipboardPng(blob: Blob): Promise<Blob> {
  if (blob.type === 'image/png') return blob
  const image = await createImageBitmap(blob)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Canvas is unavailable.')
    context.drawImage(image, 0, 0)
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(png => {
        if (png) resolve(png)
        else reject(new Error('Could not convert the frame to PNG.'))
      }, 'image/png')
    })
  } finally {
    image.close()
  }
}

function CopyFrameButton({blob}: {blob: Blob}) {
  const [status, setStatus] = useState<'idle' | 'copying' | 'copied' | 'failed'>('idle')
  async function copy() {
    setStatus('copying')
    try {
      if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
        throw new Error('Image clipboard is unavailable.')
      }
      // Start the clipboard write inside the click on browsers that require a user gesture.
      await navigator.clipboard.write([new ClipboardItem({'image/png': clipboardPng(blob)})])
      setStatus('copied')
    } catch {
      setStatus('failed')
    }
  }
  return <>
    <button type="button" aria-label="Copy image" onClick={copy} disabled={status === 'copying'}>
      {status === 'copied' ? 'Copied' : status === 'failed' ? 'Copy failed' : 'Copy image'}
    </button>
    <span className="sr-only" role="status">
      {status === 'copied' ? 'Image copied to clipboard.' : status === 'failed' ? 'Could not copy the image. Use Download to save it.' : ''}
    </span>
  </>
}

function seek(video: HTMLVideoElement, time: number): Promise<void> {
  const target = Math.max(0, Math.min(video.duration - .001, time))
  if (Math.abs(video.currentTime - target) < .0001 && video.readyState >= 2 && !video.seeking) return Promise.resolve()
  return new Promise((resolve,reject) => {
    const clean = () => { clearTimeout(timer); video.removeEventListener('seeked', done); video.removeEventListener('error', fail) }
    const done = () => { clean(); resolve() }
    const fail = () => { clean(); reject(new Error('Unable to seek this video.')) }
    const timer = setTimeout(fail, 10000)
    video.addEventListener('seeked', done); video.addEventListener('error', fail)
    video.currentTime = target
  })
}
const paths = {
  upload:'M12 16V3m-5 5 5-5 5 5M4 16v5h16v-5',
  link:'M10 13a4 4 0 0 0 6 0l4-4a4 4 0 0 0-6-6l-2 2m2 6a4 4 0 0 0-6 0l-4 4a4 4 0 0 0 6 6l2-2',
  settings:'M4 6h16M4 12h16M4 18h16M8 3v6m8 0v6m-6 0v6',
  extract:'M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5M8 8h8v8H8z',
  download:'M12 3v12m-4-4 4 4 4-4M4 17v4h16v-4',
  left:'m15 18-6-6 6-6', right:'m9 18 6-6-6-6',
  close:'m6 6 12 12M18 6 6 18',
  reset:'M3 12a9 9 0 1 1 3 6.7M3 5v7h7',
  film:'M4 3h16v18H4zM8 3v18M16 3v18M4 8h4m-4 8h4m8-8h4m-4 8h4'
}
function Icon({name}: {name: keyof typeof paths}) { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]}/></svg> }
function IconButton({name,label,...props}: ButtonHTMLAttributes<HTMLButtonElement> & {name: keyof typeof paths; label: string}) { return <button title={label} aria-label={label} {...props}><Icon name={name}/></button> }

export default function App() {
  const [source,setSource] = useState<Source | null>(null)
  const [meta,setMeta] = useState<VideoMeta | null>(null)
  const [ready,setReady] = useState(false)
  const [mode,setMode] = useState('0.5')
  const [fps,setFps] = useState<number | string>(30)
  const [nth,setNth] = useState<number | string>(1)
  const [start,setStart] = useState<number | string>(0)
  const [end,setEnd] = useState<number | string>(0)
  const [format,setFormat] = useState('image/png')
  const [showSettings,setShowSettings] = useState(false)
  const [showLink,setShowLink] = useState(false)
  const [link,setLink] = useState('')
  const [fallback,setFallback] = useState<{url:string;filename:string} | null>(null)
  const [permission,setPermission] = useState(false)
  const [importing,setImporting] = useState(false)
  const [progress,setProgress] = useState<Progress | null>(null)
  const [frames,setFrames] = useState<Frame[]>([])
  const [search,setSearch] = useState('')
  const [selected,setSelected] = useState<number | null>(null)
  const [expanded,setExpanded] = useState(false)
  const [exporting,setExporting] = useState(false)
  const [error,setError] = useState('')
  const [dragging,setDragging] = useState(false)
  const input = useRef<HTMLInputElement>(null), video = useRef<HTMLVideoElement>(null), rail = useRef<HTMLDivElement>(null)
  const auto = useRef(false), lock = useRef(false), touch = useRef(0)
  const run = useRef(0)
  const importAbort = useRef<AbortController | null>(null)
  const imageLayout = useId()
  const ownedSource = useRef<string | null>(null), ownedFrames = useRef<Frame[]>([])
  const busy = importing || !!progress || exporting
  const visible = useMemo(() => frames.filter(f => f.label.includes(search.trim())),[frames,search])
  const foundIndex = visible.findIndex(f => f.id === selected)
  const index = foundIndex < 0 && visible.length ? 0 : foundIndex
  const active = visible[index] || visible[0]
  function clearFrames() {
    ownedFrames.current.forEach(f => URL.revokeObjectURL(f.url))
    ownedFrames.current = []; setFrames([]); setSelected(null); setSearch(''); setExpanded(false)
  }
  useEffect(() => () => {
    if (ownedSource.current) URL.revokeObjectURL(ownedSource.current)
    ownedFrames.current.forEach(f => URL.revokeObjectURL(f.url))
  }, [])
  function reset() {
    run.current++; importAbort.current?.abort(); importAbort.current=null
    auto.current=false;lock.current=false
    video.current?.pause()
    if(ownedSource.current){URL.revokeObjectURL(ownedSource.current);ownedSource.current=null}
    clearFrames();setSource(null);setMeta(null);setReady(false);setStart(0);setEnd(0)
    setProgress(null);setImporting(false);setExporting(false);setError('');setFallback(null);setLink('');setPermission(false);setShowLink(false);setShowSettings(false);setDragging(false)
    if(input.current)input.current.value=''
  }
  function load(file: File, automatic = true) {
    if (!file || (!file.type.startsWith('video/') && !/\.(mp4|mov|webm|m4v|ogv)$/i.test(file.name))) throw new Error('Choose a supported video file.')
    clearFrames()
    if (ownedSource.current) URL.revokeObjectURL(ownedSource.current)
    const url = URL.createObjectURL(file); ownedSource.current = url
    auto.current = automatic; setReady(false); setMeta(null); setError(''); setFallback(null)
    setShowLink(false);setPermission(false)
    setSource({url,name:file.name})
  }
  function localFile(file?: File) { if (!file || busy || lock.current) return; try {load(file)} catch(e){setError(message(e))} }
  async function importLink(raw = link) {
    if (busy || lock.current) return
    setLink(raw)
    setFallback(null);setError('')
    let sourceLink: ReturnType<typeof classifyVideoLink>
    try {sourceLink=classifyVideoLink(raw)} catch(e){setError(message(e));setShowLink(true);return}
    const social = sourceLink.platform !== 'direct'
    if(social && !permission){setShowLink(true);setError('Confirm that you have permission to use this video, then import.');return}
    const operation=++run.current
    const controller=new AbortController();importAbort.current=controller
    lock.current = true; setImporting(true)
    let resolved: {url:string;filename:string} | null = null
    try {
      if(social){
        const result=await fetch('/api/import',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:sourceLink.url,permission:true}),signal:AbortSignal.any([controller.signal,AbortSignal.timeout(25000)])})
        const data: {error?:string;url?:string;filename?:string} = await result.json()
        if(!result.ok || typeof data.url !== 'string')throw new Error(data.error || 'Video link could not be resolved.')
        resolved={url:data.url,filename:typeof data.filename==='string'?data.filename:'video.mp4'}
      } else {
        resolved={url:sourceLink.url,filename:new URL(sourceLink.url).pathname.split('/').pop() || 'video.mp4'}
      }
      const response=await fetch(resolved.url,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(120000)])})
      if(!response.ok)throw new Error('The video host returned HTTP '+response.status+'.')
      const type=(response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
      const binary=type==='application/octet-stream' || type==='binary/octet-stream' || type===''
      if(!type.startsWith('video/') && !(binary && /\.(mp4|webm|mov|m4v|ogv)$/i.test(resolved.filename)))throw new Error('The resolved link did not return a supported video file.')
      if(Number(response.headers.get('content-length'))>MAX_BYTES)throw new Error('Video exceeds 200 MB.')
      if(!response.body)throw new Error('Empty video response.')
      const reader=response.body.getReader(),chunks:Uint8Array<ArrayBuffer>[]=[];let size=0
      try{
        while(true){
          const {done,value}=await reader.read()
          if(done)break
          size+=value.byteLength
          if(size>MAX_BYTES)throw new Error('Video exceeds 200 MB.')
          chunks.push(new Uint8Array(value))
        }
      }finally{await reader.cancel().catch(()=>{})}
      if(!size)throw new Error('The video is empty.')
      const mime=type.startsWith('video/')?type:/\.webm$/i.test(resolved.filename)?'video/webm':/\.mov$/i.test(resolved.filename)?'video/quicktime':/\.ogv$/i.test(resolved.filename)?'video/ogg':'video/mp4'
      if(operation!==run.current)return
      load(new File(chunks,resolved.filename,{type:mime}),true)
      setShowLink(false);setPermission(false)
    }catch(e){
      if(operation!==run.current)return
      if(e instanceof TypeError && resolved){setFallback(resolved);setError('The video host blocked browser access (CORS or network error). Open the resolved video, save it, then upload the file.')}
      else{setError(message(e));if(resolved && social)setFallback(resolved)}
      setShowLink(true)
    }finally{if(operation===run.current){lock.current=false;setImporting(false);importAbort.current=null}}
  }
  async function extract(full = false) {
    const v = video.current
    if (!v || v.readyState < 2 || lock.current) return
    const from = full ? 0 : Math.max(0,Number(start))
    const to = full ? v.duration : Math.min(v.duration,Number(end))
    const step = mode === 'frame' ? Math.max(1,Number(nth)||1)/Math.min(120,Math.max(1,Number(fps)||30)) : Math.max(.05,Number(mode)||.5)
    const total = Math.ceil((to-from)/step)
    if (!Number.isFinite(total) || total <= 0) {setError('Choose a valid start and end time.');return}
    if (total > MAX_FRAMES) {setError('Choose a shorter range or longer interval (maximum 1,500 frames).');return}
    const operation=++run.current
    lock.current = true; setError(''); clearFrames(); v.pause()
    setProgress({done:0,total})
    const canvas = document.createElement('canvas'); canvas.width = v.videoWidth; canvas.height = v.videoHeight
    const ctx = canvas.getContext('2d')
    const result: Frame[] = []
    try {
      if (!ctx) throw new Error('Canvas is unavailable.')
      for (let i=0;i<total;i++) {
        const time = Math.min(v.duration-.001,from+i*step)
        await seek(v,time)
        if(operation!==run.current)break
        ctx.drawImage(v,0,0)
        const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve,format,.95))
        if(operation!==run.current)break
        if (!blob) throw new Error('Could not encode frame.')
        const label = stamp(time)
        result.push({id:i,label,blob,url:URL.createObjectURL(blob),name:'frame-'+label.replace(/[:.]/g,'-')+'.'+extension(blob)})
        setProgress({done:i+1,total})
      }
    } catch(e) {if(operation===run.current)setError(message(e))}
    finally {
      if(operation===run.current){ownedFrames.current=result;setFrames(result);setSelected(result[0]?.id ?? null);setProgress(null);lock.current=false}
      else result.forEach(f=>URL.revokeObjectURL(f.url))
    }
  }
  function navigate(delta: number) {
    if (!visible.length) return
    const target = Math.max(0,Math.min(visible.length-1,(index<0?0:index)+delta))
    setSelected(visible[target].id)
  }
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (['INPUT','SELECT','TEXTAREA'].includes(e.target instanceof HTMLElement ? e.target.tagName : '')) return
      if(e.target instanceof HTMLElement && e.target.closest('[role="listbox"], [role="combobox"]'))return
      if(!expanded && e.target instanceof HTMLButtonElement)return
      if (visible.length && ['ArrowLeft','ArrowRight'].includes(e.key)) {e.preventDefault();navigate(e.key==='ArrowRight'?1:-1)}
    }
    window.addEventListener('keydown',handler)
    return () => window.removeEventListener('keydown',handler)
  },[visible,index,expanded])
  useEffect(() => {rail.current?.querySelector('[aria-current="true"]')?.scrollIntoView({block:'nearest',inline:'nearest',behavior:'smooth'})},[selected,search])
  async function exportZip() {
    if (!visible.length || busy || lock.current) return
    const operation=++run.current
    setExporting(true);setError('')
    try {const zip = new JSZip();visible.forEach(f=>zip.file(f.name,f.blob));const blob=await zip.generateAsync({type:'blob',compression:'STORE'});if(operation===run.current)save(blob,'vid-frame.zip')}
    catch(e){if(operation===run.current)setError(message(e))}finally{if(operation===run.current)setExporting(false)}
  }
  const viewerImage = active && <motion.img layoutId={'frame-image-'+imageLayout} transition={{type:'spring',stiffness:310,damping:33}} className="large" src={active.url} alt={'Screenshot at '+active.label}
    onTouchStart={e=>{touch.current=e.changedTouches[0].clientX}}
    onTouchEnd={e=>{const delta=e.changedTouches[0].clientX-touch.current;if(Math.abs(delta)>35)navigate(delta<0?1:-1)}}/>
  const viewerControls = active && <div className="viewer-controls">
    <IconButton name="left" label="Previous frame" onClick={()=>navigate(-1)} disabled={index<=0}/>
    <span>{active.label} · {Math.max(0,index)+1}/{visible.length}</span>
    <IconButton name="right" label="Next frame" onClick={()=>navigate(1)} disabled={index>=visible.length-1}/>
    <CopyFrameButton key={active.url} blob={active.blob}/>
    <button className="download-action" onClick={()=>save(active.blob,active.name)} aria-label="Download frame"><Icon name="download"/>Download</button>
  </div>
  return <MotionConfig reducedMotion="user"><Dialog.Root open={expanded} onOpenChange={setExpanded}><div className="app" onDragOver={e=>{e.preventDefault();if(!busy)setDragging(true)}} onDragLeave={e=>{if(!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)))setDragging(false)}} onDrop={e=>{e.preventDefault();setDragging(false);if(busy)return;const file=e.dataTransfer.files[0];if(file)localFile(file);else if(linkImportEnabled) {const url=e.dataTransfer.getData('text/uri-list')||e.dataTransfer.getData('text/plain');if(url)importLink(url)}}}>
    <header className="app-header"><h1 className="brand"><Icon name="film"/>vid-frame <span className="sr-only">– Video Frame Extractor</span></h1></header>
    <input ref={input} type="file" accept="video/*,.mov,.mp4,.webm" hidden onChange={e=>{localFile(e.currentTarget.files?.[0]);e.currentTarget.value=''}}/>
    <video ref={video} key={source?.url||'empty'} src={source?.url} preload="auto" muted playsInline hidden
      onLoadedMetadata={e=>{const v=e.currentTarget;setMeta({duration:v.duration,width:v.videoWidth,height:v.videoHeight});setStart(0);setEnd(v.duration)}}
      onLoadedData={()=>{setReady(true);if(auto.current){auto.current=false;extract(true)}}}
      onError={()=>{setReady(false);auto.current=false;setError('This video format could not be decoded.')}}/>
    <main className="stage">
      {progress ? <div className="progress-box"><div className="progress"><i style={{width:100*progress.done/progress.total+'%'}}/></div><p>Extracting {progress.done} / {progress.total}</p></div>
      : importing ? <p>Importing video…</p>
      : active ? <><Dialog.Trigger className="image-button" title="Expand screenshot" aria-label="Expand screenshot">{viewerImage}</Dialog.Trigger>{viewerControls}</>
      : <><button className={'drop '+(dragging?'dragging':'')} onClick={()=>input.current?.click()} disabled={busy}><span className="drop-icon"><Icon name="upload"/></span><strong>{source?source.name:'Drop your video here'}</strong><span>{meta?stamp(meta.duration)+' · '+meta.width+' × '+meta.height:'or click to browse files'}</span></button>
      {linkImportEnabled && <button className="link-toggle" onClick={()=>setShowLink(v=>!v)}><Icon name="link"/>Import from link</button>}</>}
      {linkImportEnabled && showLink && !busy && <form className="link-form" onSubmit={e=>{e.preventDefault();importLink()}}><input autoFocus type="url" required placeholder="Paste X, YouTube, Facebook or video URL" aria-label="Video URL" value={link} onChange={e=>{setLink(e.target.value);setFallback(null);setError('')}}/><button type="submit">Import</button></form>}
      {linkImportEnabled && showLink && !busy && <label className="permission-note"><input type="checkbox" checked={permission} onChange={e=>setPermission(e.target.checked)}/> I have permission to use this video.</label>}
      {linkImportEnabled && fallback && !busy && <div className="import-fallback"><a href={fallback.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Open / save video</a><button onClick={()=>input.current?.click()}>Upload saved file</button></div>}
      {error && <p role="alert" className="error">{error}</p>}
    </main>
    <div className="dock-wrap">
      {frames.length>0 && <section className="rail"><div className="rail-head"><input aria-label="Search timestamps" placeholder="Search timestamp" value={search} onChange={e=>{setSearch(e.target.value);setSelected(null)}}/><span>{visible.length} frames</span><IconButton name="left" label="Scroll thumbnails left" onClick={()=>rail.current?.scrollBy({left:-320,behavior:'smooth'})}/><IconButton name="right" label="Scroll thumbnails right" onClick={()=>rail.current?.scrollBy({left:320,behavior:'smooth'})}/><button className="export-action" disabled={busy||!visible.length} onClick={exportZip}>{exporting?'Exporting…':'Export ZIP'}</button></div>
        <div className="strip" ref={rail}>{visible.map(f=><button key={f.id} className="thumb" aria-current={active?.id===f.id} onClick={()=>setSelected(f.id)}><img src={f.url} alt={f.label} loading="lazy"/><span>{f.label}</span></button>)}</div></section>}
      {showSettings && <div className="settings"><label>Start (s)<input type="number" min="0" step=".1" value={start} onChange={e=>setStart(e.target.value)} disabled={busy}/></label><label>End (s)<input type="number" min="0" step=".1" value={end} onChange={e=>setEnd(e.target.value)} disabled={busy}/></label><label>FPS<input type="number" min="1" max="120" value={fps} onChange={e=>setFps(e.target.value)} disabled={busy}/></label><label>Every N frames<input type="number" min="1" value={nth} onChange={e=>setNth(e.target.value)} disabled={busy}/></label></div>}
      <div className="dock">
        <IconButton name="upload" label="Upload video" onClick={()=>input.current?.click()} disabled={busy}/>
        {linkImportEnabled && <IconButton name="link" label="Import from link" onClick={()=>setShowLink(v=>!v)} disabled={busy}/>}<i/>
        <ComposerSelect label="Extraction interval" value={mode} options={intervalOptions} onValueChange={setMode} disabled={busy}/>
        <i/><ComposerSelect label="Image format" value={format} options={formatOptions} onValueChange={setFormat} disabled={busy}/>
        <i/><IconButton name="settings" label="Time range and frame settings" onClick={()=>setShowSettings(v=>!v)}/>
        <button className="extract" onClick={()=>extract()} disabled={!ready||busy}><Icon name="extract"/>Extract</button>
        <i/><button className="reset-action" onClick={reset} disabled={!source&&!busy&&!link&&!error&&!frames.length}><Icon name="reset"/>Reset</button>
      </div>
    </div>
  </div>
    {active && <Dialog.Portal>
      <Dialog.Backdrop className="morph-backdrop"/>
      <Dialog.Viewport className="morph-viewport">
        <Dialog.Popup className="morph-popup">
          <Dialog.Title className="sr-only">Screenshot viewer</Dialog.Title>
          <Dialog.Description className="sr-only">Browse and download extracted screenshots using the previous and next controls.</Dialog.Description>
          <Dialog.Close className="close" aria-label="Close viewer"><Icon name="close"/></Dialog.Close>
          {viewerImage}{viewerControls}
        </Dialog.Popup>
      </Dialog.Viewport>
    </Dialog.Portal>}
  </Dialog.Root></MotionConfig>
}

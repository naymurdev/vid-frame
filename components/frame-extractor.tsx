'use client'

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Slider } from '@base-ui/react/slider'
import { ScrollArea } from '@base-ui/react/scroll-area'
import { Dialog } from '@base-ui/react/dialog'
import { motion, MotionConfig } from 'motion/react'
import { HugeiconsIcon } from '@hugeicons/react'
import {
  ArrowLeft01Icon, ArrowRight01Icon, Cancel01Icon, Copy01Icon, CornerDownLeftIcon, CropIcon, Download02Icon,
  Film01Icon, Link01Icon, ReloadIcon, ScissorIcon, Upload04Icon,
} from '@hugeicons/core-free-icons'
import { DropWave } from './drop-wave'
import { ExtractionProgress } from './extraction-progress'
import { renderStoryboard, sampleStoryboard } from '../lib/storyboard'
import { readLocalVideo, writeLocalVideo } from '../lib/local-video'
import { ComposerSelect, intervalOptions, formatOptions } from './composer-select'
import type { ButtonHTMLAttributes, DragEvent } from 'react'

type Frame = { id: number; label: string; blob: Blob; url: string; name: string }
type StoryboardFrame = Pick<Frame, 'id'|'label'|'blob'|'url'>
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

function CopyImageButton({label, getImage, imageKey = label, disabled}: {label: string; getImage: () => Promise<Blob>; imageKey?: string; disabled?: boolean}) {
  type Feedback = {key: string; status: 'idle' | 'copying' | 'copied' | 'failed'}
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  if (feedback && feedback.key !== imageKey) setFeedback(null)
  const current = feedback?.key === imageKey ? feedback : null
  const status = current?.status ?? 'idle'
  useEffect(() => {
    if (status !== 'copied' && status !== 'failed') return
    const timer = window.setTimeout(() => {
      setFeedback(latest => latest === current ? {key: imageKey, status: 'idle'} : latest)
    }, 2200)
    return () => window.clearTimeout(timer)
  }, [status, current, imageKey])
  async function copy() {
    const pending: Feedback = {key: imageKey, status: 'copying'}
    setFeedback(pending)
    try {
      if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
        throw new Error('Image clipboard is unavailable.')
      }
      // Start the clipboard write inside the click on browsers that require a user gesture.
      await navigator.clipboard.write([new ClipboardItem({'image/png': getImage()})])
      setFeedback(latest => latest === pending ? {key: imageKey, status: 'copied'} : latest)
    } catch {
      setFeedback(latest => latest === pending ? {key: imageKey, status: 'failed'} : latest)
    }
  }
  return <>
    <button type="button" className="copy-frame" aria-label={label} onClick={copy} disabled={disabled || status === 'copying'}>
      <Icon name="copy"/>
      <span key={status === 'copying' ? 'idle' : status} className="copy-frame-label" data-animate={!!current && status !== 'copying' || undefined}>
        {status === 'copied' ? 'Copied' : status === 'failed' ? 'Copy failed' : label}
      </span>
    </button>
    <span className="sr-only" role="status">
      {status === 'copied' ? 'Image copied to clipboard.' : status === 'failed' ? 'Could not copy the image. Use Download to save it.' : ''}
    </span>
  </>
}

function seek(video: HTMLVideoElement, time: number, signal?: AbortSignal): Promise<void> {
  signal?.throwIfAborted()
  const target = Math.max(0, Math.min(video.duration - .001, time))
  if (Math.abs(video.currentTime - target) < .0001 && video.readyState >= 2 && !video.seeking) return Promise.resolve()
  return new Promise((resolve,reject) => {
    const clean = () => { clearTimeout(timer); video.removeEventListener('seeked', done); video.removeEventListener('error', fail); signal?.removeEventListener('abort', abort) }
    const done = () => { clean(); resolve() }
    const fail = () => { clean(); reject(new Error('Unable to seek this video.')) }
    const abort = () => { clean(); reject(signal?.reason) }
    const timer = setTimeout(fail, 10000)
    video.addEventListener('seeked', done); video.addEventListener('error', fail)
    signal?.addEventListener('abort', abort, {once:true})
    video.currentTime = target
  })
}
const icons = {
  upload: Upload04Icon, link: Link01Icon, clip: ScissorIcon, extract: CropIcon,
  download: Download02Icon, left: ArrowLeft01Icon, right: ArrowRight01Icon, close: Cancel01Icon,
  reset: ReloadIcon, film: Film01Icon, copy: Copy01Icon, enter: CornerDownLeftIcon,
}
function Icon({name}: {name: keyof typeof icons}) {
  return <HugeiconsIcon icon={icons[name]} size={18} strokeWidth={1.7} aria-hidden="true"/>
}
const TIMELINE_STEPS = 10000

function ClipFilmstrip({url, duration}: {url: string; duration: number}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const context = canvas.current?.getContext('2d')
    if (!context) return
    const preview = document.createElement('video')
    preview.muted = true
    preview.preload = 'auto'
    let cancelled = false
    async function paint() {
      if (!context) return
      try {
        for (let i = 0; i < 8; i++) {
          await seek(preview, duration * (i + .5) / 8)
          if (cancelled) return
          const scale = Math.max(96 / preview.videoWidth, 54 / preview.videoHeight)
          const width = 96 / scale, height = 54 / scale
          context.drawImage(preview, (preview.videoWidth - width) / 2, (preview.videoHeight - height) / 2,
            width, height, i * 96, 0, 96, 54)
        }
      } catch {
        // The handles remain usable if the browser cannot seek thumbnail previews.
      }
    }
    preview.addEventListener('loadeddata', paint, {once:true})
    preview.src = url
    return () => {
      cancelled = true
      preview.removeEventListener('loadeddata', paint)
      preview.removeAttribute('src')
      preview.load()
    }
  }, [url, duration])
  return <canvas className="clip-filmstrip" ref={canvas} width={768} height={54} aria-hidden="true"/>
}

function IconButton({name,label,...props}: ButtonHTMLAttributes<HTMLButtonElement> & {name: keyof typeof icons; label: string}) { return <button title={label} aria-label={label} {...props}><Icon name={name}/></button> }

export default function App() {
  const [source,setSource] = useState<Source | null>(null)
  const [meta,setMeta] = useState<VideoMeta | null>(null)
  const [ready,setReady] = useState(false)
  const [mode,setMode] = useState('0.5')
  const [start,setStart] = useState(0)
  const [end,setEnd] = useState(0)
  const [format,setFormat] = useState('image/png')
  const [showLink,setShowLink] = useState(false)
  const [link,setLink] = useState('')
  const [fallback,setFallback] = useState<{url:string;filename:string} | null>(null)
  const [permission,setPermission] = useState(false)
  const [importing,setImporting] = useState(false)
  const [progress,setProgress] = useState<Progress | null>(null)
  const [frames,setFrames] = useState<Frame[]>([])
  const [view,setView] = useState<'frames'|'storyboard'>('frames')
  const [storyboard,setStoryboard] = useState<StoryboardFrame[]>([])
  const [storyboardGap,setStoryboardGap] = useState(3)
  const [gapInput,setGapInput] = useState('3')
  const [storyboardError,setStoryboardError] = useState('')
  const [storyboardProgress,setStoryboardProgress] = useState<Progress | null>(null)
  const [search,setSearch] = useState('')
  const [selected,setSelected] = useState<number | null>(null)
  const [expanded,setExpanded] = useState(false)
  const [storyboardPreview,setStoryboardPreview] = useState<StoryboardFrame | null>(null)
  const [exporting,setExporting] = useState(false)
  const [error,setError] = useState('')
  const [dragging,setDragging] = useState(false)
  const [editingClip,setEditingClip] = useState(false)
  const [wave,setWave] = useState<{id:number;direction:'outward'|'inward'} | null>(null)
  const waveId = useRef(0)
  const finishWave = useCallback((id: number) => setWave(current => current?.id === id ? null : current), [])
  const input = useRef<HTMLInputElement>(null), video = useRef<HTMLVideoElement>(null), rail = useRef<HTMLDivElement>(null)
  const lock = useRef(false), touch = useRef(0)
  const run = useRef(0)
  const importAbort = useRef<AbortController | null>(null)
  const imageLayout = useId()
  const ownedSource = useRef<string | null>(null), ownedFrames = useRef<Frame[]>([])
  const storageVersion = useRef(0)
  const busy = importing || !!progress || exporting || wave?.direction === 'inward'
  const visible = useMemo(() => frames.filter(f => f.label.includes(search.trim())),[frames,search])
  const foundIndex = visible.findIndex(f => f.id === selected)
  const index = foundIndex < 0 && visible.length ? 0 : foundIndex
  const active = visible[index] || visible[0]
  const expandedPanel = view === 'storyboard' ? storyboardPreview : null
  const showClip = Boolean(source && meta && ready && !busy && view === 'frames' && (editingClip || !active))
  const storyboardSource = view === 'storyboard' && ready ? source?.url : undefined
  useEffect(() => {
    setStoryboard([])
    setStoryboardError('')
    setStoryboardProgress(null)
    if (!storyboardSource) return
    const controller = new AbortController()
    const {signal} = controller
    let resources: StoryboardFrame[] = []
    void sampleStoryboard(storyboardSource,start,end,storyboardGap,signal,seek,
      (done,total)=>setStoryboardProgress({done,total})).then(panels => {
      if (signal.aborted) return
      resources = panels.map(({time,blob}, id) => ({id,label:stamp(time),blob,url:URL.createObjectURL(blob)}))
      setStoryboard(resources)
    }).catch(error => { if (!signal.aborted) setStoryboardError(message(error)) })
    return () => {
      controller.abort()
      resources.forEach(frame => URL.revokeObjectURL(frame.url))
    }
  }, [storyboardSource,start,end,storyboardGap])
  useEffect(() => {
    let cancelled = false
    void readLocalVideo().then(file => {
      if (!file || cancelled || storageVersion.current) return
      const url = URL.createObjectURL(file)
      ownedSource.current = url
      setSource({url,name:file.name})
      setEditingClip(true)
    }).catch(() => {})
    return () => { cancelled = true }
  }, [])
  function rememberVideo(file?: File) {
    const version = ++storageVersion.current
    void writeLocalVideo(file).catch(() => {
      if (version === storageVersion.current) setError(file ? 'The video could not be saved for reloads.' : 'The saved video could not be cleared.')
    })
  }
  function commitStoryboardGap() {
    const gap = Number(gapInput)
    if (Number.isFinite(gap) && gap >= .1) {
      setStoryboardGap(gap)
      setGapInput(String(gap))
    } else setGapInput(String(storyboardGap))
  }
  function updateClip(values: readonly number[], duration: number, activeIndex: number) {
    const [from, to] = values.map(value => value * duration / TIMELINE_STEPS)
    setStart(from)
    setEnd(to)
    const v = video.current
    if (v) v.currentTime = Math.max(0, Math.min(v.duration - .001, activeIndex === 0 ? from : to))
  }
  function clearFrames() {
    setView('frames')
    ownedFrames.current.forEach(f => URL.revokeObjectURL(f.url))
    ownedFrames.current = []; setFrames([]); setSelected(null); setSearch(''); setExpanded(false); setStoryboardPreview(null)
  }
  useEffect(() => () => {
    if (ownedSource.current) URL.revokeObjectURL(ownedSource.current)
    ownedFrames.current.forEach(f => URL.revokeObjectURL(f.url))
  }, [])
  function reset() {
    rememberVideo()
    run.current++; importAbort.current?.abort(); importAbort.current=null
    lock.current=false
    setWave(null);setEditingClip(false)
    video.current?.pause()
    if(ownedSource.current){URL.revokeObjectURL(ownedSource.current);ownedSource.current=null}
    clearFrames();setSource(null);setMeta(null);setReady(false);setStart(0);setEnd(0)
    setProgress(null);setImporting(false);setExporting(false);setError('');setFallback(null);setLink('');setPermission(false);setShowLink(false);setDragging(false)
    if(input.current)input.current.value=''
  }
  function load(file: File) {
    const imageExtension = file.name.match(/\.(png|jpe?g|webp|gif|avif)$/i)?.[1].toLowerCase()
    const image = /^image\/(png|jpeg|webp|gif|avif)$/.test(file.type) || Boolean(imageExtension)
    const supportedVideo = file.type.startsWith('video/') || /\.(mp4|mov|webm|m4v|ogv|mkv|avi)$/i.test(file.name)
    if (!image && !supportedVideo) throw new Error('Choose a video or a PNG, JPEG, WebP, GIF, or AVIF image.')
    rememberVideo(image ? undefined : file)
    video.current?.pause()
    clearFrames()
    if (ownedSource.current) URL.revokeObjectURL(ownedSource.current)
    ownedSource.current = null
    setReady(false); setMeta(null); setError(''); setFallback(null)
    setShowLink(false);setPermission(false)
    setEditingClip(!image)
    if (image) {
      const type = file.type.startsWith('image/') ? file.type : 'image/' + (/^jpe?g$/.test(imageExtension ?? '') ? 'jpeg' : imageExtension)
      const blob = file.type === type ? file : file.slice(0, file.size, type)
      const frame = {id: 0, label: stamp(0), blob, url: URL.createObjectURL(blob), name: file.name}
      ownedFrames.current = [frame]
      setFrames([frame]);setSelected(0);setSource(null)
      return
    }
    const url = URL.createObjectURL(file); ownedSource.current = url
    setSource({url,name:file.name})
  }
  function localFile(file?: File) {
    if (!file || busy || lock.current) return
    try {
      load(file)
      setWave({id:++waveId.current,direction:'outward'})
    } catch(e) {
      setError(message(e))
    }
  }
  function dropMedia(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    setDragging(false)
    if (busy || lock.current) return
    const file = event.dataTransfer.files[0]
    if (file) {
      localFile(file)
    } else if (linkImportEnabled) {
      const url = event.dataTransfer.getData('text/uri-list') || event.dataTransfer.getData('text/plain')
      if (url) void importLink(url)
    }
  }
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
      load(new File(chunks,resolved.filename,{type:mime}))
      setShowLink(false);setPermission(false)
    }catch(e){
      if(operation!==run.current)return
      if(e instanceof TypeError && resolved){setFallback(resolved);setError('The video host blocked browser access (CORS or network error). Open the resolved video, save it, then upload the file.')}
      else{setError(message(e));if(resolved && social)setFallback(resolved)}
      setShowLink(true)
    }finally{if(operation===run.current){lock.current=false;setImporting(false);importAbort.current=null}}
  }
  async function extract() {
    const v = video.current
    if (!v || v.readyState < 2 || lock.current) return
    const from = Math.max(0,Number(start))
    const to = Math.min(v.duration,Number(end))
    const step = Number(mode)
    const total = Math.ceil((to-from)/step)
    if (!Number.isFinite(total) || total <= 0) {setError('Choose a valid start and end time.');return}
    if (total > MAX_FRAMES) {setError('Choose a shorter range or longer interval (maximum 1,500 frames).');return}
    const operation=++run.current
    lock.current = true; setError(''); clearFrames(); v.pause(); setEditingClip(false)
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
      if (operation === run.current && result.length === total && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        await new Promise(resolve => setTimeout(resolve, 180))
      }
    } catch(e) {if(operation===run.current)setError(message(e))}
    finally {
      if(operation===run.current){
        if (result.length === total && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
          setWave({id:++waveId.current,direction:'inward'})
        }
        ownedFrames.current=result;setFrames(result);setSelected(result[0]?.id ?? null);setProgress(null);lock.current=false
      }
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
      if (view === 'storyboard') return
      if (['INPUT','SELECT','TEXTAREA'].includes(e.target instanceof HTMLElement ? e.target.tagName : '')) return
      if(e.target instanceof HTMLElement && e.target.closest('[role="listbox"], [role="combobox"]'))return
      if(!expanded && e.target instanceof HTMLButtonElement)return
      if (visible.length && ['ArrowLeft','ArrowRight'].includes(e.key)) {e.preventDefault();navigate(e.key==='ArrowRight'?1:-1)}
    }
    window.addEventListener('keydown',handler)
    return () => window.removeEventListener('keydown',handler)
  },[visible,index,expanded,view])
  useEffect(() => {rail.current?.querySelector('[aria-current="true"]')?.scrollIntoView({block:'nearest',inline:'nearest',behavior:'smooth'})},[selected,search])
  async function exportZip() {
    if (!visible.length || busy || lock.current) return
    const operation=++run.current
    setExporting(true);setError('')
    try {const zip = new JSZip();visible.forEach(f=>zip.file(f.name,f.blob));const blob=await zip.generateAsync({type:'blob',compression:'STORE'});if(operation===run.current)save(blob,'vid-frame.zip')}
    catch(e){if(operation===run.current)setError(message(e))}finally{if(operation===run.current)setExporting(false)}
  }
  const viewerImage = active && <motion.img layoutId={'frame-image-'+imageLayout} transition={{type:'spring',stiffness:310,damping:33}} className="large" src={active.url} alt={source ? 'Screenshot at '+active.label : active.name}
    onError={()=>setError('This browser could not display the image. Try PNG or JPEG.')}
    onTouchStart={e=>{touch.current=e.changedTouches[0].clientX}}
    onTouchEnd={e=>{const delta=e.changedTouches[0].clientX-touch.current;if(Math.abs(delta)>35)navigate(delta<0?1:-1)}}/>
  const viewerControls = active && <div className="viewer-controls">
    <IconButton name="left" label="Previous frame" onClick={()=>navigate(-1)} disabled={index<=0}/>
    <span>{active.label} · {Math.max(0,index)+1}/{visible.length}</span>
    <IconButton name="right" label="Next frame" onClick={()=>navigate(1)} disabled={index>=visible.length-1}/>
    <CopyImageButton imageKey={active.url} label="Copy image" getImage={()=>clipboardPng(active.blob)}/>
    <button className="download-action" onClick={()=>save(active.blob,active.name)} aria-label="Download frame"><Icon name="download"/>Download</button>
  </div>
  async function downloadStoryboard() {
    try {
      save(await renderStoryboard(storyboard), 'vidframe-storyboard.png')
    } catch (error) {
      setError(message(error))
    }
  }
  return <MotionConfig reducedMotion="user"><Dialog.Root open={expanded} onOpenChange={setExpanded}><div className="app" data-wave={wave?.direction} data-results={!!source && frames.length > 0 || undefined} onDragOver={e=>{e.preventDefault();if(!busy)setDragging(true)}} onDragLeave={e=>{if(!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)))setDragging(false)}} onDrop={dropMedia}>
    {wave !== null && <DropWave key={wave.id} id={wave.id} direction={wave.direction} onComplete={finishWave}/>}
    <header className="app-header"><h1 className="brand"><Icon name="film"/>vid-frame <span className="sr-only">– Video Frame Extractor</span></h1></header>
    <input ref={input} type="file" accept="video/*,.mkv,.avi,image/png,image/jpeg,image/webp,image/gif,image/avif" hidden onChange={e=>{localFile(e.currentTarget.files?.[0]);e.currentTarget.value=''}}/>
    <main className="stage">
    <video className="clip-preview" data-revealed={showClip && wave === null || undefined} ref={video} key={source?.url||'empty'} src={source?.url} preload="auto" muted playsInline hidden={!showClip}
      onLoadedMetadata={e=>{const v=e.currentTarget;setMeta({duration:v.duration,width:v.videoWidth,height:v.videoHeight});setStart(0);setEnd(v.duration)}}
      onLoadedData={()=>setReady(true)}
      onError={()=>{if(source){setReady(false);setError('This browser could not play the video. Try an H.264 MP4 or WebM.')}}}/>
      {progress ? <ExtractionProgress done={progress.done} total={progress.total}/>
      : importing ? <p>Importing video…</p>
      : showClip ? null
      : view === 'storyboard' && source ? <section className="storyboard-panel" aria-label="Storyboard">
        <ScrollArea.Root className="storyboard-scroll">
          <ScrollArea.Viewport className="storyboard-viewport">
            <ScrollArea.Content>
        {storyboard.length > 0 && <ol className="storyboard-grid" aria-label="Storyboard panels">
          {storyboard.map((frame, panel) => <li key={frame.id}>
            <Dialog.Trigger type="button" aria-label={'Enlarge panel ' + (panel + 1) + ' at ' + frame.label}
              onClick={()=>setStoryboardPreview(frame)}>
              <motion.img layoutId={imageLayout + '-storyboard-' + frame.id} transition={{type:'spring',stiffness:310,damping:33}} src={frame.url} alt="" draggable={false}/>
              <span>{panel + 1} <time>{frame.label}</time></span>
            </Dialog.Trigger>
          </li>)}
        </ol>}
            </ScrollArea.Content>
          </ScrollArea.Viewport>
          <ScrollArea.Scrollbar orientation="vertical" className="storyboard-scrollbar">
            <ScrollArea.Thumb className="storyboard-scroll-thumb"/>
          </ScrollArea.Scrollbar>
          {!storyboard.length && <div className="storyboard-loading">
            {storyboardError ? <p className="storyboard-status" role="alert">{storyboardError}</p>
              : storyboardProgress && <ExtractionProgress {...storyboardProgress} label="Building storyboard"/>}
          </div>}
        </ScrollArea.Root>
        <div className="viewer-controls storyboard-controls">
          <form className="storyboard-gap" onSubmit={event=>{event.preventDefault();commitStoryboardGap()}}>
            <label htmlFor={imageLayout + '-gap'}>Gap</label>
            <input id={imageLayout + '-gap'} type="number" aria-label="Storyboard gap in seconds" min="0.1" step="any" required value={gapInput}
              onChange={event=>setGapInput(event.target.value)}/>
            <button type="submit" aria-label="Apply storyboard gap" title="Apply gap in seconds"><Icon name="enter"/></button>
          </form>
          <CopyImageButton label="Copy storyboard" imageKey={source.url + ':' + storyboardGap} disabled={!storyboard.length} getImage={()=>renderStoryboard(storyboard)}/>
          <button type="button" className="download-action" disabled={!storyboard.length} onClick={downloadStoryboard}><Icon name="download"/>Download</button>
        </div>
      </section>
      : active ? <><Dialog.Trigger className="image-button" title="Expand screenshot" aria-label="Expand screenshot">{viewerImage}</Dialog.Trigger>{viewerControls}</>
      : <><button className={'drop '+(dragging?'dragging':'')} onClick={()=>input.current?.click()} disabled={busy}><span className="drop-icon"><Icon name="upload"/></span><strong>{source?source.name:'Drop a video or image'}</strong><span>{meta?stamp(meta.duration)+' · '+meta.width+' × '+meta.height:'or click to browse files'}</span></button>
      {linkImportEnabled && <button className="link-toggle" onClick={()=>setShowLink(v=>!v)}><Icon name="link"/>Import from link</button>}</>}
      {linkImportEnabled && showLink && !busy && <form className="link-form" onSubmit={e=>{e.preventDefault();importLink()}}><input autoFocus type="url" required placeholder="Paste X, YouTube, Facebook or video URL" aria-label="Video URL" value={link} onChange={e=>{setLink(e.target.value);setFallback(null);setError('')}}/><button type="submit">Import</button></form>}
      {linkImportEnabled && showLink && !busy && <label className="permission-note"><input type="checkbox" checked={permission} onChange={e=>setPermission(e.target.checked)}/> I have permission to use this video.</label>}
      {linkImportEnabled && fallback && !busy && <div className="import-fallback"><a href={fallback.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Open / save video</a><button onClick={()=>input.current?.click()}>Upload saved file</button></div>}
      {error && <p role="alert" className="error">{error}</p>}
      {source && ready && !progress && <div className="result-view-switch" role="group" aria-label="Result view">
        <button type="button" aria-pressed={view === 'frames'} onClick={()=>setView('frames')}>Frames</button>
        <button type="button" aria-pressed={view === 'storyboard'} onClick={()=>setView('storyboard')}>Storyboard</button>
      </div>}
    </main>
    <div className="dock-wrap">
      {view === 'frames' && frames.length>0 && <section className="rail" inert={wave?.direction === 'inward'}><div className="rail-head"><input aria-label="Search timestamps" placeholder="Search timestamp" value={search} onChange={e=>{setSearch(e.target.value);setSelected(null)}}/><span>{visible.length} frames</span><IconButton name="left" label="Scroll thumbnails left" onClick={()=>rail.current?.scrollBy({left:-320,behavior:'smooth'})}/><IconButton name="right" label="Scroll thumbnails right" onClick={()=>rail.current?.scrollBy({left:320,behavior:'smooth'})}/><button className="export-action" disabled={busy||!visible.length} onClick={exportZip}>{exporting?'Exporting…':'Export ZIP'}</button></div>
        <ScrollArea.Root className="frame-scroll"><ScrollArea.Viewport className="frame-scroll-viewport" ref={rail}><ScrollArea.Content className="strip">{visible.map(f=><button key={f.id} className="thumb" aria-current={active?.id===f.id} onClick={()=>setSelected(f.id)}><img src={f.url} alt={f.label} loading="lazy"/><span>{f.label}</span></button>)}</ScrollArea.Content></ScrollArea.Viewport><ScrollArea.Scrollbar orientation="horizontal" className="frame-scrollbar"><ScrollArea.Thumb className="frame-scroll-thumb"/></ScrollArea.Scrollbar></ScrollArea.Root></section>}
      {showClip && source && meta && <section className="clip-editor" aria-label="Clip range" inert={wave !== null} data-revealed={wave === null || undefined}>
        <div className="clip-times" aria-hidden="true"><span>{stamp(start)}</span><span>{stamp(end)}</span></div>
        <Slider.Root
          value={[start / meta.duration, end / meta.duration].map(value=>Math.round(value * TIMELINE_STEPS))}
          max={TIMELINE_STEPS} largeStep={250} minStepsBetweenValues={1} thumbCollisionBehavior="none"
          onValueChange={(values, details)=>updateClip(values,meta.duration,details.activeThumbIndex)}>
          <Slider.Control className="clip-control">
            <Slider.Track className="clip-track">
              <ClipFilmstrip key={source.url} url={source.url} duration={meta.duration}/>
              <Slider.Indicator className="clip-selection" style={{position:'absolute',insetBlockStart:0}}/>
            </Slider.Track>
            <Slider.Thumb className="clip-handle" index={0} getAriaLabel={()=>'Clip start'}
              getAriaValueText={(_,value)=>stamp(value * meta.duration / TIMELINE_STEPS)}/>
            <Slider.Thumb className="clip-handle" index={1} getAriaLabel={()=>'Clip end'}
              getAriaValueText={(_,value)=>stamp(value * meta.duration / TIMELINE_STEPS)}/>
          </Slider.Control>
        </Slider.Root>
      </section>}
      <div className="dock">
        <div className="dock-group">
        <IconButton name="upload" label="Upload video" onClick={()=>input.current?.click()} disabled={busy}/>
        {linkImportEnabled && <IconButton name="link" label="Import from link" onClick={()=>setShowLink(v=>!v)} disabled={busy}/>}<i/>
        <ComposerSelect label="Extraction interval" value={mode} compactLabel={mode + 's'} options={intervalOptions} onValueChange={setMode} disabled={busy}/>
        <i/><ComposerSelect label="Image format" value={format} options={formatOptions} onValueChange={setFormat} disabled={busy}/>
        </div>
        <i/>
        <div className="dock-group">
        {ready && !showClip && <IconButton name="clip" label="Edit clip" disabled={busy} onClick={()=>setEditingClip(true)}/>}
        <button className="extract" aria-label="Extract" title="Extract" onClick={()=>extract()} disabled={!ready||busy||!!wave||end<=start}><Icon name="extract"/><span className="extract-label">Extract</span></button>
        <i className="reset-divider"/><button className="reset-action" onClick={reset} disabled={!source&&!busy&&!link&&!error&&!frames.length}><Icon name="reset"/>Reset</button>
        <i/><a className="github-action" href="https://github.com/naymurdev/vid-frame" target="_blank" rel="noreferrer" aria-label="View VidFrame on GitHub" title="View on GitHub">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4"/>
            <path d="M9 18c-4.51 2-5-2-7-2"/>
          </svg>
        </a>
        </div>
      </div>
    </div>
  </div>
    {(active || expandedPanel) && <Dialog.Portal>
      <Dialog.Backdrop className="morph-backdrop"/>
      <Dialog.Viewport className="morph-viewport">
        <Dialog.Popup className="morph-popup">
          <Dialog.Title className="sr-only">{expandedPanel ? 'Storyboard panel at ' + expandedPanel.label : 'Screenshot viewer'}</Dialog.Title>
          <Dialog.Description className="sr-only">{expandedPanel ? 'Enlarged storyboard panel.' : 'Browse and download extracted screenshots using the previous and next controls.'}</Dialog.Description>
          <Dialog.Close className="close" aria-label="Close viewer"><Icon name="close"/></Dialog.Close>
          {expandedPanel ? <motion.img layoutId={imageLayout + '-storyboard-' + expandedPanel.id} transition={{type:'spring',stiffness:310,damping:33}}
            className="large storyboard-expanded-image" src={expandedPanel.url} alt={'Storyboard panel at ' + expandedPanel.label}/>
            : <>{viewerImage}{viewerControls}</>}
        </Dialog.Popup>
      </Dialog.Viewport>
    </Dialog.Portal>}
  </Dialog.Root></MotionConfig>
}

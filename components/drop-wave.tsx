'use client'

import { useEffect, useRef } from 'react'
import { createCardRipple } from '../lib/displacement-card-ripple'
import { createCenteredWave } from '../lib/drop-refraction'

const clamp = (value: number) => Math.min(1, Math.max(0, value))
const ease = (value: number) => {
  const t = clamp(value)
  return t * t * (3 - 2 * t)
}

async function captureChrome(app: HTMLElement, bounds: DOMRect) {
  const { toCanvas } = await import('html-to-image')
  const scene = document.createElement('canvas')
  const ratio = Math.min(devicePixelRatio || 1, 1600 / Math.max(bounds.width, bounds.height))
  scene.width = Math.max(1, Math.round(bounds.width * ratio))
  scene.height = Math.max(1, Math.round(bounds.height * ratio))
  const context = scene.getContext('2d')
  if (!context) return
  context.scale(scene.width / bounds.width, scene.height / bounds.height)
  context.fillStyle = getComputedStyle(document.documentElement).backgroundColor
  context.fillRect(0, 0, bounds.width, bounds.height)

  // Capture only the visible page controls. The video and results reveal after the wave.
  const layers = await Promise.all(Array.from(app.querySelectorAll<HTMLElement>('.app-header,.dock')).map(async node => {
    const rect = node.getBoundingClientRect()
    return {rect, canvas: await toCanvas(node, {pixelRatio: ratio, width: rect.width, height: rect.height})}
  }))
  for (const {rect, canvas} of layers) {
    context.drawImage(canvas, rect.left - bounds.left, rect.top - bounds.top, rect.width, rect.height)
  }
  return scene
}

export function DropWave({id, direction, onComplete}: {
  id: number
  direction: 'outward' | 'inward'
  onComplete: (id: number) => void
}) {
  const layer = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const overlay = layer.current
    const app = overlay?.parentElement
    if (!overlay || !app) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      onComplete(id)
      return
    }

    const bounds = app.getBoundingClientRect()
    const farEdge = Math.hypot(bounds.width / 2, bounds.height / 2 / .76)
    const duration = 1550
    let cancelled = false
    let animation = 0
    let captureTimeout = 0
    let optical: ReturnType<typeof createCardRipple>
    let fallback: ReturnType<typeof createCenteredWave>
    const targets = Array.from(app.querySelectorAll<HTMLElement>('.brand,.dock button,.dock a')).map(element => {
      const rect = element.getBoundingClientRect()
      const x = (rect.left + rect.right - bounds.left - bounds.right) / 2
      const y = (rect.top + rect.bottom - bounds.top - bounds.bottom) / 2
      const distance = Math.hypot(x, y / .76)
      return {element, distance, x: x / Math.max(1, distance), y: y / Math.max(1, distance)}
    })

    const attach = (canvas: HTMLCanvasElement) => {
      overlay.append(canvas)
      overlay.dataset.renderedWave = ''
    }
    const startFallback = () => {
      fallback = createCenteredWave(bounds.width, bounds.height)
      if (fallback) attach(fallback.canvas)
      else overlay.dataset.fallbackWave = ''
    }

    const start = async () => {
      const scene = await Promise.race([
        captureChrome(app, bounds).catch(() => undefined),
        new Promise<undefined>(resolve => {
          captureTimeout = window.setTimeout(() => resolve(undefined), 450)
        }),
      ])
      clearTimeout(captureTimeout)
      if (cancelled) return
      if (scene) optical = createCardRipple(scene, bounds.width, bounds.height, bounds.width / 2, bounds.height / 2, 4)
      if (optical) {
        attach(optical.canvas)
        overlay.dataset.opticalWave = ''
      } else {
        startFallback()
      }

      const started = performance.now()
      const bandWidth = Math.max(105, Math.min(190, Math.min(bounds.width, bounds.height) * .25))
      const paint = (now: number) => {
        const progress = clamp((now - started) / duration)
        if (progress === 1) {
          onComplete(id)
          return
        }
        const phase = direction === 'inward' ? 1 - progress : progress
        const radius = (farEdge + 260) * phase ** 1.18
        const launch = ease(progress / .3)
        const power = (125 / 72) * launch * (1 - progress ** 4)
        if (optical) {
          overlay.style.opacity = String(ease(progress / .06) * ease((1 - progress) / .24))
          if (!optical.paint(radius, power, launch)) {
            optical.dispose()
            optical = undefined
            delete overlay.dataset.opticalWave
            delete overlay.dataset.renderedWave
            overlay.style.removeProperty('opacity')
            startFallback()
          }
        } else {
          if (fallback && !fallback.paint(radius, Math.min(1, power))) {
            fallback.dispose()
            fallback = undefined
            delete overlay.dataset.renderedWave
            overlay.dataset.fallbackWave = ''
          }
          for (const {element, distance, x, y} of targets) {
            const band = (distance - radius) / bandWidth
            const amplitude = Math.exp(-band * band) * Math.min(1, power)
            const shift = 45 * band * amplitude
            element.style.translate = (x * shift) + 'px ' + (y * shift) + 'px'
            element.style.scale = String(1 + amplitude * .09)
          }
        }
        animation = requestAnimationFrame(paint)
      }
      animation = requestAnimationFrame(paint)
    }

    void start()
    return () => {
      cancelled = true
      clearTimeout(captureTimeout)
      cancelAnimationFrame(animation)
      optical?.dispose()
      fallback?.dispose()
      for (const {element} of targets) {
        element.style.removeProperty('translate')
        element.style.removeProperty('scale')
      }
    }
  }, [id, direction, onComplete])

  return <div ref={layer} className="drop-wave-layer" data-direction={direction} aria-hidden="true"/>
}

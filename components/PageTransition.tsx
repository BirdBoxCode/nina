'use client'

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { AnimatePresence, motion } from 'framer-motion'
import { CANVAS_MAP, canvasBounds, canvasKey, canvasPoint, thumbSrc, type CanvasPoint } from '@/lib/canvasMap'

// Night navy: the home page's Selected work ground (PIGMENT.nightNavy).
const PANEL = '#1B254A'
/* The crest rides the panel as a paper-coloured cut-out. */
const CUTOUT = '#EFEBE2'
const CREST = '/images/assets/opera-senza.png'
const EASE: [number, number, number, number] = [0.76, 0, 0.24, 1]

/** Wipe in, carry the crest to its new spot, swap the route, wipe out. Durations in ms. */
const COVER_MS = 550
const HOLD_MS = 600
const REVEAL_MS = 550
/* The crest's glide to its spot on the new page, inside the hold. */
const GLIDE_MS = 450

/* Camera move: where the browser has view transitions, the pages are frames on one canvas
   (lib/canvasMap.ts) and the view travels between them instead of the wipe. Between
   neighbouring pages it glides, pulling back a little mid-move. Crossing the canvas (one
   side of Home to the other) it zooms out until the whole sheet is in view, holds a beat,
   and zooms into the new page. The wipe above stays for browsers without view transitions. */
const PAN_MS = 900
const ZOOM_MS = 1500
/* Zoom move timeline, as shares of ZOOM_MS: zoomed out by `out`, zooming in from `hold`. */
const ZOOM_PHASES = { out: 0.38, hold: 0.54 }
/* How far the view pulls back at the middle of a glide (0.06 = to 94%). */
const PULL_BACK = 0.06
/* Frame pitch on the canvas, in viewport sizes: the extra is canvas showing between frames. */
const FRAME_GAP = 1.12
/* Zoomed all the way out, the whole canvas fills this share of the screen. */
const OVERVIEW_FILL = 0.86
/* A page arriving by a camera move starts its entrance this long after mounting, so it
   rises in as the view settles. */
const PAN_REVEAL_S = 0.55
/* The crest's name while it glides between pages (styled in globals.css). */
const CREST_NAME = 'nr-crest'

function canPan() {
  return typeof document !== 'undefined' && 'startViewTransition' in document
}

const easeInOut = (u: number) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2)
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
/* Zoom changes evenly in log space, so zooming out and in feel equally paced. */
const zoomLerp = (a: number, b: number, t: number) => Math.exp(lerp(Math.log(a), Math.log(b), t))
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

/** The camera: the canvas point (px) at the centre of the screen, and the zoom. */
type Cam = { x: number; y: number; z: number }

/** The camera over a move's progress u (0–1): a glide from a to b, or, given an overview,
    out to it, a hold, and in to b. */
function cameraPath(a: Cam, b: Cam, overview: Cam | null) {
  if (!overview) {
    return (u: number): Cam => {
      const e = easeInOut(u)
      return { x: lerp(a.x, b.x, e), y: lerp(a.y, b.y, e), z: 1 - PULL_BACK * Math.sin(Math.PI * u) }
    }
  }
  const o = overview
  const { out, hold } = ZOOM_PHASES
  return (u: number): Cam => {
    if (u <= out) {
      const e = easeInOut(u / out)
      return { x: lerp(a.x, o.x, e), y: lerp(a.y, o.y, e), z: zoomLerp(a.z, o.z, e) }
    }
    if (u < hold) return o
    const e = easeInOut((u - hold) / (1 - hold))
    return { x: lerp(o.x, b.x, e), y: lerp(o.y, b.y, e), z: zoomLerp(o.z, b.z, e) }
  }
}

/** Keyframes placing one frame (centred at canvas px fx, fy; drawn by an element `ew` px
    wide) on screen as the camera follows `path`. */
function frameKeyframes(fx: number, fy: number, ew: number, path: (u: number) => Cam, steps: number): Keyframe[] {
  const W = window.innerWidth
  const H = window.innerHeight
  return Array.from({ length: steps + 1 }, (_, i) => {
    const cam = path(i / steps)
    const left = (fx - W / 2 - cam.x) * cam.z + W / 2
    const top = (fy - H / 2 - cam.y) * cam.z + H / 2
    const scale = (cam.z * W) / ew
    return {
      transformOrigin: '0 0',
      transform: `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px) scale(${scale.toFixed(4)})`,
    }
  })
}

/* The canvas stills, decoded once and kept, so a zoom never waits on them twice. */
let thumbsReady: Promise<unknown> | null = null
export function preloadCanvasThumbs() {
  if (typeof window === 'undefined') return
  thumbsReady ??= Promise.all(
    Object.keys(CANVAS_MAP).map((key) => {
      const img = new Image()
      img.src = thumbSrc(key)
      return img.decode().catch(() => {})
    })
  )
}

/**
 * The other pages as stills, for the zoomed-out canvas: one element each, half viewport
 * size, every one its own view-transition layer so the camera can place it. They wait just
 * below the screen, so on the page itself they never show (a clipped box would stop the
 * browser capturing them). Removed again when the move ends.
 */
function addThumbs(skip: (string | null)[], px: (p: CanvasPoint) => { x: number; y: number }) {
  const W = window.innerWidth
  const H = window.innerHeight
  const layer = document.createElement('div')
  layer.setAttribute('aria-hidden', 'true')
  layer.style.cssText = 'position:fixed;left:0;top:100vh;width:0;height:0;pointer-events:none'
  const thumbs: { name: string; x: number; y: number }[] = []
  Object.entries(CANVAS_MAP).forEach(([key, page], i) => {
    if (skip.includes(key)) return
    const el = document.createElement('div')
    el.style.cssText =
      `position:absolute;left:0;top:0;width:${W / 2}px;height:${H / 2}px;` +
      `background:#EFEBE2 url(${thumbSrc(key)}) center / cover no-repeat`
    const name = `cv-thumb-${i}`
    el.style.setProperty('view-transition-name', name)
    el.style.setProperty('view-transition-class', 'cv-thumb')
    layer.appendChild(el)
    thumbs.push({ name, ...px(page) })
  })
  document.body.appendChild(layer)
  return { layer, thumbs }
}

function nameCrest(el: Element | null | undefined, name: string) {
  if (el instanceof HTMLElement) el.style.setProperty('view-transition-name', name)
}

type Phase = 'idle' | 'cover' | 'hold' | 'reveal'
type Box = { left: number; top: number; width: number; height: number }

const TransitionContext = createContext<(href: string) => void>(() => {})

/** True while the panel is covering the viewport — i.e. a new page mounting now is hidden. */
const CoveredContext = createContext(false)

export function usePageTransition() {
  return useContext(TransitionContext)
}

export function useTransitionCovered() {
  return useContext(CoveredContext)
}

/** Seconds a page mounting under the panel must wait before its reveal is visible. */
export const REVEAL_CLEAR_DELAY = canPan() ? PAN_REVEAL_S : (HOLD_MS + REVEAL_MS) / 1000

/**
 * Crests that take part in the transition carry `data-transition-crest`: the home hero
 * crest and the nav-bar crest. Returns the first one actually showing on screen.
 */
function findCrest(exclude?: Set<Element>): { el: Element; box: Box } | null {
  const vw = window.innerWidth
  const vh = window.innerHeight
  for (const el of document.querySelectorAll('[data-transition-crest]')) {
    if (exclude?.has(el)) continue
    const r = el.getBoundingClientRect()
    if (r.width < 1 || r.bottom <= 0 || r.top >= vh || r.right <= 0 || r.left >= vw) continue
    if (getComputedStyle(el).opacity === '0') continue
    return { el, box: { left: r.left, top: r.top, width: r.width, height: r.height } }
  }
  return null
}

/** No crest on screen: start from the middle of the viewport. */
function centreBox(): Box {
  const width = Math.min(window.innerWidth * 0.3, 220)
  const height = width * (1328 / 1192)
  return {
    left: (window.innerWidth - width) / 2,
    top: (window.innerHeight - height) / 2,
    width,
    height,
  }
}

export function PageTransitionProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const pathname = usePathname()
  const [phase, setPhase] = useState<Phase>('idle')
  // Camera move: true from the click until the view has settled on the new page.
  const [panning, setPanning] = useState(false)
  const busy = useRef(false)
  // Resolves the camera move's wait for the new route, once it has rendered.
  const arrived = useRef<(() => void) | null>(null)

  useEffect(() => {
    arrived.current?.()
    arrived.current = null
  }, [pathname])
  // Where the cut-out sits: `from` is the crest on the page being left, `to` its spot on
  // the page arriving (null until that page has mounted under the panel).
  const [from, setFrom] = useState<Box | null>(null)
  const [to, setTo] = useState<Box | null>(null)
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])
  const frame = useRef(0)

  useEffect(() => {
    const pending = timers.current
    return () => {
      pending.forEach(clearTimeout)
      cancelAnimationFrame(frame.current)
    }
  }, [])

  const navigate = useCallback(
    (href: string) => {
      // Ignore clicks fired while a transition is already running.
      if (phase !== 'idle' || busy.current) return

      if (canPan()) {
        busy.current = true
        const W = window.innerWidth
        const H = window.innerHeight
        const fromKey = canvasKey(pathname)
        const toKey = canvasKey(href)
        const from = canvasPoint(pathname)
        const to = canvasPoint(href)
        const px = (p: CanvasPoint) => ({ x: p.x * W * FRAME_GAP, y: p.y * H * FRAME_GAP })
        const a = { ...px(from), z: 1 }
        const b = { ...px(to), z: 1 }
        // Reduced motion, or two pages on the same spot: the browser's soft cross-fade.
        const moving =
          (a.x !== b.x || a.y !== b.y) && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
        // Crossing from one side of Home to the other: zoom out to the whole canvas.
        const crossing = moving && Math.abs(to.x - from.x) >= 2
        let overview: Cam | null = null
        if (crossing) {
          const bd = canvasBounds()
          const fit = Math.min(1 / (bd.spanX * FRAME_GAP + 1), 1 / (bd.spanY * FRAME_GAP + 1))
          overview = { ...px({ x: bd.cx, y: bd.cy }), z: OVERVIEW_FILL * fit }
          preloadCanvasThumbs()
        }

        const root = document.documentElement
        if (moving) root.classList.add('cv-pan')

        // On a glide the crest travels to its spot on the new page; on a zoom it stays
        // part of its page.
        const outgoing = new Set(document.querySelectorAll('[data-transition-crest]'))
        const oldCrest = crossing ? undefined : findCrest()?.el
        nameCrest(oldCrest, CREST_NAME)
        let newCrest: Element | undefined
        let stills: ReturnType<typeof addThumbs> | null = null
        setPanning(true)

        const done = () => {
          root.classList.remove('cv-pan')
          nameCrest(newCrest, '')
          stills?.layer.remove()
          setPanning(false)
          busy.current = false
        }

        let vt: ViewTransition
        try {
          vt = document.startViewTransition(async () => {
            nameCrest(oldCrest, '')
            if (crossing) {
              await Promise.race([thumbsReady, wait(400)])
              stills = addThumbs([fromKey, toKey], px)
            }
            await new Promise<void>((resolve) => {
              arrived.current = resolve
              setTimeout(resolve, 1500)
              router.push(href)
            })
            // One more task for the new page to settle. Not requestAnimationFrame: the browser
            // holds frames while a view transition is being set up, so it would never fire.
            await wait(0)
            if (!crossing) {
              newCrest = findCrest(outgoing)?.el
              nameCrest(newCrest, CREST_NAME)
            }
          })
        } catch {
          // Transition refused outright: navigate plainly so the link never goes dead.
          done()
          router.push(href)
          return
        }

        vt.ready
          .then(() => {
            if (!moving) return
            const path = cameraPath(a, b, overview)
            const steps = crossing ? 60 : 32
            const timing: KeyframeAnimationOptions = {
              duration: crossing ? ZOOM_MS : PAN_MS,
              easing: 'linear',
              fill: 'forwards',
            }
            const place = (x: number, y: number, ew: number, pseudoElement: string) =>
              root.animate(frameKeyframes(x, y, ew, path, steps), { ...timing, pseudoElement })
            place(a.x, a.y, W, '::view-transition-old(root)')
            place(b.x, b.y, W, '::view-transition-new(root)')
            stills?.thumbs.forEach((t) => place(t.x, t.y, W / 2, `::view-transition-group(${t.name})`))
          })
          .catch(() => {})
        vt.finished.catch(() => {}).finally(done)
        return
      }

      // Every crest on the outgoing page, so the search below only accepts a new one.
      const outgoing = new Set(document.querySelectorAll('[data-transition-crest]'))
      setFrom(findCrest()?.box ?? centreBox())
      setTo(null)
      setPhase('cover')

      timers.current.push(
        setTimeout(() => {
          setPhase('hold')
          // Swap the route while the panel fully covers the viewport.
          router.push(href)

          // Watch for the new page's crest; once it mounts, the cut-out glides onto it.
          // Give up in time for the glide to finish before the reveal.
          const deadline = performance.now() + HOLD_MS - GLIDE_MS
          const look = () => {
            const found = findCrest(outgoing)
            if (found) setTo(found.box)
            else if (performance.now() < deadline) frame.current = requestAnimationFrame(look)
          }
          frame.current = requestAnimationFrame(look)
        }, COVER_MS)
      )

      timers.current.push(
        setTimeout(() => setPhase('reveal'), COVER_MS + HOLD_MS)
      )

      timers.current.push(
        setTimeout(() => setPhase('idle'), COVER_MS + HOLD_MS + REVEAL_MS)
      )
    },
    [phase, router, pathname]
  )

  const covered = phase === 'cover' || phase === 'hold' || panning
  const crest = to ?? from

  return (
    <TransitionContext.Provider value={navigate}>
      <CoveredContext.Provider value={covered}>{children}</CoveredContext.Provider>

      <AnimatePresence>
        {phase !== 'idle' && (
          // The panel stays put and its edge sweeps across (clip-path), rather than the
          // panel sliding: so the crest inside holds its place on screen, and the edge
          // turns it to a cut-out as it passes on the way in, and back on the way out.
          <motion.div
            key="page-transition"
            className="fixed inset-0 z-[200] pointer-events-none"
            initial={{ clipPath: 'inset(0% 100% 0% 0%)' }}
            animate={{ clipPath: covered ? 'inset(0% 0% 0% 0%)' : 'inset(0% 0% 0% 100%)' }}
            transition={{ duration: (covered ? COVER_MS : REVEAL_MS) / 1000, ease: EASE }}
            style={{ backgroundColor: PANEL }}
          >
            {crest && (
              <motion.div
                aria-hidden="true"
                className="absolute left-0 top-0"
                initial={false}
                animate={crest}
                transition={{ duration: GLIDE_MS / 1000, ease: EASE }}
                style={{
                  backgroundColor: CUTOUT,
                  WebkitMaskImage: `url(${CREST})`,
                  maskImage: `url(${CREST})`,
                  WebkitMaskSize: 'contain',
                  maskSize: 'contain',
                  WebkitMaskRepeat: 'no-repeat',
                  maskRepeat: 'no-repeat',
                  WebkitMaskPosition: 'center',
                  maskPosition: 'center',
                }}
              />
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </TransitionContext.Provider>
  )
}

interface TransitionLinkProps extends React.AnchorHTMLAttributes<HTMLAnchorElement> {
  href: string
}

/** Anchor that routes through the wipe instead of navigating immediately. */
export function TransitionLink({ href, children, onClick, onMouseEnter, onFocus, ...rest }: TransitionLinkProps) {
  const navigate = usePageTransition()
  const router = useRouter()
  // Load the page on hover or focus, so the camera move isn't kept waiting on it.
  const prefetch = () => {
    if (!href.startsWith('/')) return
    router.prefetch(href)
    preloadCanvasThumbs()
  }

  return (
    <a
      href={href}
      onMouseEnter={(e) => {
        onMouseEnter?.(e)
        prefetch()
      }}
      onFocus={(e) => {
        onFocus?.(e)
        prefetch()
      }}
      onClick={(e) => {
        onClick?.(e)
        // Let modified clicks (new tab, download) behave natively.
        if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
        e.preventDefault()
        navigate(href)
      }}
      {...rest}
    >
      {children}
    </a>
  )
}

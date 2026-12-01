'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Image from 'next/image'
import type { SelectedWork } from '@/lib/sanity/queries'
import { animate, motion, useDragControls, useMotionValue } from 'framer-motion'
import { TransitionLink, useTransitionCovered, REVEAL_CLEAR_DELAY } from '@/components/PageTransition'
import { NavBand, NavCrest, NAV_TRANSITION, navBarPad, navIconWidth, useScrolled } from '@/components/SideNav'
import { INK_RGB, PALETTE, PIGMENT, PLANES } from '@/lib/palette'
import { HomeIntro, useIntroOnce, type IntroLayout } from '@/components/HomeIntro'
import { InkArt } from '@/components/InkArt'
import { FlowerIcon, FlowerStrip } from '@/components/FlowerIcon'
import { Glint, MoteField, NightAir, type MoteLayer, type MoteRise } from '@/components/NightAtmosphere'

/* Cursor depth on the hero. Each layer shifts by its depth in px at the viewport edge:
   positive follows the cursor (near), negative runs against it (far). Uses the standalone
   `translate` property, which composes with each element's existing transform. */
const depth = (px: number) => `calc(var(--nr-dx, 0) * ${px}px) calc(var(--nr-dy, 0) * ${px}px)`
const DEPTH_EASE = 'translate .9s cubic-bezier(.2,.7,.2,1)'
const DEPTH = { bar: 4, ghost: -24, wings: -10, logo: 8 }
/* The crest's shadow on the paper: static, at its old resting value. Shared with the intro
   so its crest lands identical to this one. */
const CREST_SHADOW = `drop-shadow(3px 8px 10px rgba(${INK_RGB}, 0.3))`

/* Play stays up this long after the cursor leaves the wordmark, so the gap to it can be crossed. */
const PLAY_LINGER = 300
/* Menu labels sit at mixed depths (10–22px) so they part from one another in space. */
const labelDepth = (i: number) => 10 + ((i * 5) % 13)

/* --- Design tokens (organic: ink on paper, see lib/palette.ts) --- */
const PAPER = PALETTE.paper
const INK = PALETTE.ink
const MUTED = PALETTE.inkSoft
const DIMMED = PALETTE.inkFaint
const RULE = PALETTE.rule
const ACCENT = PALETTE.ink

/* Dusk section: Selected work sits on night violet, faded in from the paper so the hero's
   wings sink behind it. Light text and beige line art on top. */
const NIGHT_TEXT = PALETTE.paperLight
const NIGHT_LABEL = PIGMENT.lavenderMist
const NIGHT_RULE = 'rgba(197, 200, 245, .22)'
/* How far the paper takes to turn to night at the top of the section. */
const NIGHT_FADE = 'clamp(220px, 38vh, 420px)'
/* The fade follows a smootherstep curve sampled finely: a few straight segments left
   visible creases (bands) where each one met the next. */
const NIGHT_GROUND = `linear-gradient(to bottom, ${Array.from({ length: 25 }, (_, i) => {
  const t = i / 24
  const a = t * t * t * (t * (t * 6 - 15) + 10)
  return `rgba(47, 46, 69, ${a.toFixed(3)}) calc(${NIGHT_FADE} * ${t.toFixed(4)})`
}).join(', ')})`
/* Glass over the night: the far wings, dragon and sword blur as they pass behind it. */
const GLASS: React.CSSProperties = {
  backdropFilter: 'blur(16px) saturate(1.15)',
  WebkitBackdropFilter: 'blur(16px) saturate(1.15)',
}
/* Card frames: frameNight (#3B3A55) as tinted glass, with a faint lit top edge. */
const GLASS_FRAME: React.CSSProperties = {
  ...GLASS,
  background: 'rgba(59, 58, 85, .45)',
  // Lit top edge and rim, plus a soft drop shadow so the cards lift off the night.
  boxShadow:
    'inset 0 1px 0 rgba(246, 243, 236, .08), inset 0 0 0 1px rgba(197, 200, 245, .07), 0 26px 50px -20px rgba(20, 19, 34, .6)',
}
/* Behind text: borderless glass, feathered at the edges so no pane shows. */
const GLASS_HAZE: React.CSSProperties = {
  ...GLASS,
  WebkitMaskImage: 'radial-gradient(closest-side, #000 55%, transparent)',
  maskImage: 'radial-gradient(closest-side, #000 55%, transparent)',
}
/* NIGHT_FADE in px, for the canvas motes. */
const nightFadePx = () => Math.min(420, Math.max(220, window.innerHeight * 0.38))

/* Glowing motes in three depth planes on the night.
   Further back: smaller, dimmer, slower on scroll. The near plane is large, soft and out
   of focus, and passes over the cards faster than the page. Colours: lavenderMist and
   sageMist. */
const MOTE_COLORS = ['197, 200, 245', '197, 200, 245', '203, 204, 188']
const MOTES_FAR: MoteLayer = {
  count: 22, narrowCount: 10, size: [7, 14], alpha: [0.35, 0.75], rise: [4, 9],
  sway: 8, parallax: 0.15, soft: 0.35, colors: MOTE_COLORS, glow: true, flare: 0.5,
}
const MOTES_MID: MoteLayer = {
  count: 12, narrowCount: 6, size: [11, 22], alpha: [0.5, 1], rise: [8, 16],
  sway: 14, parallax: 0.45, soft: 0.1, colors: MOTE_COLORS, glow: true, flare: 1,
}
const MOTES_NEAR: MoteLayer = {
  count: 5, narrowCount: 0, size: [22, 40], alpha: [0.08, 0.16], rise: [12, 22],
  sway: 24, parallax: 1.35, soft: 1, colors: ['197, 200, 245'], glow: true,
}
/* Far and mid motes rise on out of the night into the paper above as soft periwinkle-
   violet haze (no core), thinning out within 200px past the visible edge: a hint of
   what's below. */
const NIGHT_RISE: MoteRise = { above: 200, color: '120, 125, 178', alpha: 0.9 }

/* Far wings on scroll: they rise at this share of the hero scroll (slow, so they settle
   just above the middle of the screen) and recede to FAR_RECEDE scale as they do. */
const FAR_DRIFT = 0.12
const FAR_RECEDE = 0.92
/* Far wings: two copies that swap across the night's fade edge, --nt px down the screen. */
const FAR_EDGE = [`calc(var(--nt) + ${NIGHT_FADE} * .35)`, `calc(var(--nt) + ${NIGHT_FADE} * .8)`]
const FAR_TONES = [
  { color: INK, alpha: PLANES.far.alpha, mask: `linear-gradient(to bottom, #000 ${FAR_EDGE[0]}, transparent ${FAR_EDGE[1]})` },
  { color: PAPER, alpha: 0.1, mask: `linear-gradient(to bottom, transparent ${FAR_EDGE[0]}, #000 ${FAR_EDGE[1]})` },
]
/* Wings sinking under the night: at full cover they keep this much opacity and blur this many px. */
const SINK = { alpha: 0.25, blur: 9 }

/* --- Assets. Paths confirmed against /public by checksum against the handoff set. --- */
const ART = {
  ninaro: '/images/assets/ninaro.png',
  ornament: '/images/assets/opera-senza.png',
  icon1: '/images/assets/icons/icon 1.png',
  icon3: '/images/assets/icons/icon 3.png',
}

/* Vector line art (Paper, "SVG Frame"), coloured by CSS. Preferred over the PNGs above. */
const SVG = {
  crest: { src: '/images/assets/svg/crest.svg', ratio: 1603.889 / 1787 },
  wingLeft: { src: '/images/assets/svg/wings-left.svg', ratio: 2400 / 844 },
  wingRight: { src: '/images/assets/svg/wings-right.svg', ratio: 2400 / 842 },
  dragon: { src: '/images/assets/svg/dragon.svg', ratio: 2400 / 1395 },
  sword: { src: '/images/assets/svg/sword.svg', ratio: 804 / 1953.036 },
  bull: { src: '/images/assets/svg/bull.svg', ratio: 1515.629 / 994 },
  shell: { src: '/images/assets/svg/shell.svg', ratio: 1514.639 / 970 },
  marking: { src: '/images/assets/svg/marking.svg', ratio: 757.631 / 2420 },
  marking2: { src: '/images/assets/svg/marking-2.svg', ratio: 1514.735 / 1285 },
}

/* Crest/wordmark width; the wings are sized off it so they keep the design's proportion.
   Grows on large screens so the hero holds the page; height-capped so short laptops keep
   the whole cluster in view. Unchanged at 1440 wide. */
const LOGO_W = 'clamp(140px, min(19vw, 44vh), 340px)'

/* Play group, beside the wordmark and scaled with it so it never runs off a narrow screen.
   The green strip (78×247) is turned to a row: its height is the strip's width. */
const PLAY_ROW_H = `calc(${LOGO_W} * 0.15)`
const PLAY_ROW_W = `calc(${LOGO_W} * 0.15 * 247 / 78)`
const PLAY_TEXT = `clamp(12px, calc(${LOGO_W} * 0.057), 17px)`
const PLAY_GAP = '16px'

/* Wings flank the crest: ~1.75× its width, a small gap off its edge, centred on its
   height (crest art is 1192×1328, so its middle sits at 0.557 of the logo width). */
const WING: React.CSSProperties = {
  position: 'absolute',
  top: `calc(${LOGO_W} * 0.557)`,
  width: `calc(${LOGO_W} * 1.75)`,
  maxWidth: 'none',
  height: 'auto',
  transform: 'translateY(-50%)',
  pointerEvents: 'none',
}
const WING_GAP = `calc(100% + ${LOGO_W} * 0.12)`

const EASE = 'cubic-bezier(.2,.7,.2,1)'

/* Load sequence, in seconds from the start: crest, wordmark, its light pass, top bar,
   then the wings unfurl as the finale and the scroll line settles last. */
const LOAD = {
  crest: 0.15,
  wordmark: 0.6,
  sheen: 1.45,
  bar: 1.0,
  wings: 1.3,
  wingStagger: 0.1,
  cue: 2.2,
  done: 3.6,
  name: 1.0,
  roles: 1.5,
}
/* Wings ink in along their lines, once: seconds per strand, and between strands. */
const WING_DRAW = { duration: 3.2, stagger: 0.16, width: 60 }
/* After the intro, the name and roles fade in this long after the hand-off. */
const AFTER_INTRO = 0.2

/* Scroll parallax speeds, relative to the page (1 = moves with it, 0 = holds still). */
const PARALLAX = {
  logo: 1.12,
  wings: 0.6,
  dragon: 0.6,
  sword: 0.2,
}
const MENU_STAGGER = 70

/* How far the logo tilts, in degrees, with the cursor at the far edge of the viewport. */
const LOGO_TILT = 7

/* Menu icons swell toward the cursor: full ICON_GROW scale at the edge, none past ICON_REACH px. */
const ICON_GROW = 0.12
const ICON_REACH = 180

const GRAIN_URL =
  `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='220' height='220'>` +
  `<filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/>` +
  `<feColorMatrix type='saturate' values='0'/></filter>` +
  `<rect width='220' height='220' filter='url(%23n)' opacity='0.34'/></svg>")`

/* Thrown background art may hang this share of itself past the section's edges. */
const DRAG_OVERHANG = 0.6
/* Glide home after `returnAfter`: a soft spring with a slight overshoot (none when calm). */
const RETURN_SPRING = { type: 'spring', stiffness: 90, damping: 12 } as const
const RETURN_SPRING_CALM = { type: 'spring', stiffness: 90, damping: 30 } as const
/* Opacity lift and scale while the art is hovered or held, so it reads as something to pick up. */
const DRAG_LIFT = 2
const DRAG_SCALE = 1.03
/* Only the drawn lines are grabbable. The art's alpha is sampled into a map this wide, and a
   press counts within this many screen px of a line so thin strokes are not fiddly. */
const HIT_MAP_W = 256
const HIT_TOLERANCE = 9
const HIT_ALPHA = 24
/* One loose wobble the first time the art scrolls into view: a hint it can be moved. */
const WOBBLE = [0, -2.2, 1.6, -0.8, 0]
/* Hover on the art is only re-checked once scrolling has been still this long (ms). */
const SCROLL_SETTLE = 150

/**
 * Background art the visitor can pick up and throw; it bounces off the edges of `bounds`.
 * Thrown art stays where it lands, or with `returnAfter` glides home that long after release.
 * Only its drawn lines take the pointer, and only where nothing else on the page sits above.
 */
function DragArt({
  src,
  bounds,
  enabled,
  calm,
  opacity,
  hint,
  overhang = DRAG_OVERHANG,
  bounce = 'bounds',
  returnAfter,
  onHot,
  className,
  glint,
  children,
}: {
  /** The art's image, read for the line-only hit test. */
  src: string
  bounds?: React.RefObject<HTMLElement | null>
  enabled: boolean
  /** Reduced motion: no throw momentum, wobble or scale. */
  calm: boolean
  /** Resting opacity; omit when a parent owns it. */
  opacity?: number
  hint?: boolean
  /** Share of the art's own size it may hang past the bounds. */
  overhang?: number
  /** 'viewport': bounce off the part of `bounds` on screen when grabbed (ignores overhang). */
  bounce?: 'bounds' | 'viewport'
  /** Ms after release before it glides back home; a new grab cancels it. */
  returnAfter?: number
  onHot?: (hot: boolean) => void
  className?: string
  /** A light layer over the art that travels with it but is not dimmed by `opacity`. */
  glint?: React.ReactNode
  children: React.ReactNode
}) {
  const ref = useRef<HTMLDivElement | null>(null)
  const alpha = useRef<{ data: Uint8ClampedArray; w: number; h: number } | null>(null)
  const heldRef = useRef(false)
  const [hot, setHot] = useState(false)
  const [held, setHeld] = useState(false)
  const controls = useDragControls()
  const rotate = useMotionValue(0)
  // Drag offset, owned here so the art can be sent home after a throw.
  const x = useMotionValue(0)
  const y = useMotionValue(0)
  const homeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(
    () => () => {
      if (homeTimer.current) clearTimeout(homeTimer.current)
    },
    [],
  )

  useEffect(() => {
    onHot?.(hot)
  }, [hot, onHot])

  // Alpha map for the hit test, read once per image.
  useEffect(() => {
    if (!enabled) return
    let live = true
    const img = new window.Image()
    img.onload = () => {
      if (!live) return
      const w = HIT_MAP_W
      const h = Math.max(1, Math.round((w * img.naturalHeight) / img.naturalWidth))
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      if (!ctx) return
      ctx.drawImage(img, 0, 0, w, h)
      alpha.current = { data: ctx.getImageData(0, 0, w, h).data, w, h }
    }
    img.src = src
    return () => {
      live = false
    }
  }, [enabled, src])

  // Hover is tracked from the window, not the element: its box is mostly empty space, and
  // it only takes pointer events while the cursor is on a line.
  useEffect(() => {
    if (!enabled) return
    let frame = 0
    let last: { x: number; y: number } | null = null

    const onLine = (x: number, y: number) => {
      const el = ref.current
      const map = alpha.current
      if (!el || !map) return false
      const r = el.getBoundingClientRect()
      if (x < r.left - HIT_TOLERANCE || x > r.right + HIT_TOLERANCE) return false
      if (y < r.top - HIT_TOLERANCE || y > r.bottom + HIT_TOLERANCE) return false
      const mx = ((x - r.left) / r.width) * map.w
      const my = ((y - r.top) / r.height) * map.h
      const rad = Math.ceil((HIT_TOLERANCE * map.w) / r.width)
      let found = false
      for (let dy = -rad; dy <= rad && !found; dy++) {
        for (let dx = -rad; dx <= rad; dx++) {
          if (dx * dx + dy * dy > rad * rad) continue
          const px = Math.round(mx + dx)
          const py = Math.round(my + dy)
          if (px < 0 || py < 0 || px >= map.w || py >= map.h) continue
          if (map.data[(py * map.w + px) * 4 + 3] > HIT_ALPHA) {
            found = true
            break
          }
        }
      }
      if (!found) return false
      // Covered by something else (a card, the heading): leave the pointer to it.
      const top = document.elementFromPoint(x, y)
      return !top || top.contains(el) || el.contains(top)
    }

    const update = () => {
      frame = 0
      if (!last) return
      if (!heldRef.current) setHot(onLine(last.x, last.y))
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    // While the page scrolls, lines sliding under a resting cursor would flick the art
    // lit and unlit (and force a hit test each frame), which read as a stutter. So the
    // state holds while scrolling, and is checked once when the scroll settles.
    let scrolling: ReturnType<typeof setTimeout> | null = null
    const onScroll = () => {
      if (scrolling) clearTimeout(scrolling)
      scrolling = setTimeout(() => {
        scrolling = null
        schedule()
      }, SCROLL_SETTLE)
    }
    const onMove = (e: PointerEvent) => {
      last = { x: e.clientX, y: e.clientY }
      // Browsers may send synthetic moves during a scroll; those wait for it to settle too.
      if (!scrolling) schedule()
    }
    const onLeave = () => {
      last = null
      if (!heldRef.current) setHot(false)
    }

    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('scroll', onScroll, { passive: true })
    document.documentElement.addEventListener('pointerleave', onLeave)
    return () => {
      cancelAnimationFrame(frame)
      if (scrolling) clearTimeout(scrolling)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('scroll', onScroll)
      document.documentElement.removeEventListener('pointerleave', onLeave)
    }
  }, [enabled])

  // Wobble hint, once, when the art first comes into view.
  useEffect(() => {
    const el = ref.current
    if (!hint || !enabled || calm || !el) return
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return
        io.disconnect()
        animate(rotate, WOBBLE, { duration: 0.9, ease: 'easeInOut', delay: 0.3 })
      },
      { threshold: 0.35 },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [hint, enabled, calm, rotate])

  const lifted = enabled && (hot || held)
  const artOpacity = opacity === undefined ? undefined : lifted ? Math.min(1, opacity * DRAG_LIFT) : opacity

  return (
    <>
      <motion.div
        ref={ref}
        className={className}
        drag={enabled}
        dragListener={false}
        dragControls={controls}
        dragConstraints={bounds}
        dragElastic={0.12}
        dragMomentum={!calm}
        // Art placed partly off-edge by design widens the bounds by `overhang` of its own
        // size rather than snapping fully inside.
        onMeasureDragConstraints={(c) => {
          const el = ref.current
          if (!el) return
          if (bounce === 'viewport') {
            // framer measures the art without its drag offset, and `c` holds the offsets
            // that keep it inside `bounds`. From those and the bounds' screen box, recover
            // the art's resting box on screen, then cut the limits to the visible screen.
            const b = bounds?.current?.getBoundingClientRect()
            if (!b) return c
            const art = { left: b.left - c.left, top: b.top - c.top, right: b.right - c.right, bottom: b.bottom - c.bottom }
            // Home (0) always stays in range, so art resting partly off-edge by design is
            // never yanked in when grabbed.
            return {
              left: Math.min(Math.max(c.left, -art.left), 0),
              right: Math.max(Math.min(c.right, window.innerWidth - art.right), 0),
              top: Math.min(Math.max(c.top, -art.top), 0),
              bottom: Math.max(Math.min(c.bottom, window.innerHeight - art.bottom), 0),
            }
          }
          const w = el.offsetWidth * overhang
          const h = el.offsetHeight * overhang
          return { left: c.left - w, right: c.right + w, top: c.top - h, bottom: c.bottom + h }
        }}
        onPointerDown={(e) => {
          if (hot) controls.start(e)
        }}
        onDragStart={() => {
          heldRef.current = true
          setHeld(true)
          // Picked up again: cancel any pending or running trip home.
          if (homeTimer.current) clearTimeout(homeTimer.current)
          homeTimer.current = null
          x.stop()
          y.stop()
        }}
        onDragEnd={() => {
          heldRef.current = false
          setHeld(false)
          if (returnAfter === undefined) return
          homeTimer.current = setTimeout(() => {
            homeTimer.current = null
            const spring = calm ? RETURN_SPRING_CALM : RETURN_SPRING
            animate(x, 0, spring)
            animate(y, 0, spring)
          }, returnAfter)
        }}
        animate={{ scale: lifted && !calm ? DRAG_SCALE : 1 }}
        transition={{ scale: { duration: 0.4, ease: [0.2, 0.7, 0.2, 1] } }}
        style={{
          x,
          y,
          rotate,
          // With a glint the art's own wrapper takes the opacity, so the light stays bright.
          opacity: glint || opacity === undefined ? undefined : artOpacity,
          transition: 'opacity .4s ease',
          position: glint ? 'relative' : undefined,
          pointerEvents: lifted ? 'auto' : 'none',
          cursor: lifted ? (held ? 'grabbing' : 'grab') : undefined,
          touchAction: 'none',
        }}
      >
        {glint ? (
          <>
            <div style={{ height: '100%', opacity: artOpacity, transition: 'opacity .4s ease' }}>{children}</div>
            {glint}
          </>
        ) : (
          children
        )}
      </motion.div>
    </>
  )
}

const CATS = [
  { label: 'Murals', href: '/walls', left: '25%', top: '21%', rot: 0, ghost: SVG.bull.src },
  { label: 'Paintings', href: '/paintings', left: '20%', top: '36%', rot: 0, ghost: SVG.marking.src },
  { label: 'Illustrations', href: '/illustration', left: '17%', top: '53%', rot: 0, ghost: SVG.dragon.src },
  { label: 'Installations', href: '/installations', left: '18%', top: '68%', rot: 0, ghost: SVG.shell.src },
  { label: 'Stage Design', href: '/stage-design', left: '75%', top: '21%', rot: 0, ghost: SVG.marking2.src },
  { label: 'Workshops', href: '/workshops', left: '80%', top: '36%', rot: 0, ghost: SVG.sword.src },
  { label: 'About', href: '/bio-contact', left: '83%', top: '53%', rot: 0, ghost: SVG.marking.src },
  { label: 'Shop', href: '/shop', left: '82%', top: '68%', rot: 0, ghost: SVG.shell.src },
] as const

/**
 * Selected work. Titles are placeholders from the design — swap for real project
 * names once the featured set comes from the project data source.
 * `span` carries only the >=900px design spans; below that cards stack 1-up then 2-up.
 */
const WORKS = [
  { title: 'Uroboro', cat: 'Murals', href: '/walls', span: 'min-[900px]:col-span-7', ratio: '4 / 3', mt: undefined, delay: 0 },
  { title: 'Notte Chiara', cat: 'Paintings', href: '/paintings', span: 'min-[900px]:col-span-5', ratio: '3 / 4', mt: 'clamp(0px, 6vw, 92px)', delay: 80 },
  { title: 'Drago', cat: 'Illustration', href: '/illustration', span: 'min-[900px]:col-span-4', ratio: '1 / 1', mt: undefined, delay: 0 },
  { title: 'Soglia', cat: 'Installations', href: '/installations', span: 'min-[900px]:col-span-8', ratio: '16 / 9', mt: 'clamp(0px, 4vw, 58px)', delay: 80 },
  { title: 'Scena Viva', cat: 'Stage design', href: '/stage-design', span: 'min-[900px]:col-start-2 min-[900px]:col-span-5', ratio: '5 / 4', mt: 'clamp(0px, 3vw, 40px)', delay: 0 },
  { title: 'Do Your Own', cat: 'Workshops', href: '/workshops', span: 'min-[900px]:col-span-4', ratio: '3 / 4', mt: 'clamp(0px, 9vw, 150px)', delay: 80 },
]

/**
 * Nav labels: the top bar pair and the footer links, its only users. Neutronic Rounded
 * regular with light tracking; the top bar pair overrides weight and tracking for Bold caps.
 */
const MICRO: React.CSSProperties = {
  fontFamily: 'var(--font-sans)',
  fontWeight: 400,
  fontSize: '18px',
  letterSpacing: '.06em',
}

/**
 * Scroll fade-ups. Anything at or above the fold on mount reveals immediately so a
 * mid-page refresh is never blank; a scroll pass flushes anything the observer missed
 * on a fast jump. No IntersectionObserver reveals everything.
 */
function useReveal() {
  const nodes = useRef<Map<number, HTMLElement>>(new Map())
  const [revealed, setRevealed] = useState<ReadonlySet<number>>(new Set())

  const register = useCallback(
    (i: number) => (el: HTMLElement | null) => {
      if (el) nodes.current.set(i, el)
      else nodes.current.delete(i)
    },
    []
  )

  useEffect(() => {
    const current = nodes.current
    const show = (i: number) =>
      setRevealed((prev) => (prev.has(i) ? prev : new Set(prev).add(i)))

    if (!('IntersectionObserver' in window)) {
      setRevealed(new Set(current.keys()))
      return
    }

    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (!e.isIntersecting) return
          const i = Number((e.target as HTMLElement).dataset.revealIndex)
          show(i)
          io.unobserve(e.target)
        })
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.05 }
    )

    const flush = () => {
      current.forEach((el, i) => {
        if (el.getBoundingClientRect().top < window.innerHeight * 0.92) {
          show(i)
          io.unobserve(el)
        }
      })
    }

    current.forEach((el) => io.observe(el))
    flush()
    window.addEventListener('scroll', flush, { passive: true })

    return () => {
      io.disconnect()
      window.removeEventListener('scroll', flush)
    }
  }, [])

  /** Inline style for reveal target `i`: `dur` seconds, `travel` px, optional ms delay. */
  const revealStyle = (
    i: number,
    dur: number,
    travel: number,
    delay = 0
  ): React.CSSProperties => ({
    opacity: revealed.has(i) ? 1 : 0,
    transform: revealed.has(i) ? 'none' : `translateY(${travel}px)`,
    transition: `opacity ${dur}s ${EASE} ${delay}ms, transform ${dur}s ${EASE} ${delay}ms`,
  })

  return { register, revealStyle }
}

/* --- Hero name and roles --- */
const NAME_WORDS = [
  { text: 'NINA', weight: 100 },
  { text: 'ROSSI', weight: 500 },
]

const ROLES = ['Creative Artist', 'Tattooist', 'Illustrator']

/* The one entrance the name and roles have: a soft fade of the finished text. */
const softIn = (startAt: number) => `nr-soft-in 1.2s ease-out ${startAt.toFixed(2)}s both`

/** NINA ROSSI. Fades in once, finished, and then holds still. */
function HeroName({
  startAt,
  rootRef,
  style,
}: {
  startAt: number
  rootRef: React.RefObject<HTMLHeadingElement | null>
  style: React.CSSProperties
}) {
  return (
    <h1
      ref={rootRef}
      aria-label="Nina Rossi"
      className="m-0 pointer-events-none whitespace-nowrap"
      style={{ fontFamily: 'var(--font-sans)', lineHeight: 1, letterSpacing: '.02em', color: INK, ...style }}
    >
      <span aria-hidden="true" className="block" style={{ animation: softIn(startAt) }}>
        {NAME_WORDS.map((w, wi) => (
          <React.Fragment key={w.text}>
            {wi > 0 && ' '}
            <span style={{ fontWeight: w.weight }}>{w.text}</span>
          </React.Fragment>
        ))}
      </span>
    </h1>
  )
}

/** The first role, static. Every role is still read out to screen readers. */
function HeroRoles({
  startAt,
  rootRef,
  align,
  style,
}: {
  startAt: number
  rootRef: React.RefObject<HTMLParagraphElement | null>
  align: 'end' | 'center'
  style: React.CSSProperties
}) {
  return (
    <p
      ref={rootRef}
      className="relative m-0 grid pointer-events-none"
      // top: the word boxes' descender padding sits below the text; shift by half of it so
      // the phrase centres on the same line as the name.
      style={{ fontFamily: 'var(--font-sans)', lineHeight: 1, letterSpacing: '.01em', color: MUTED, justifyItems: align, top: '.07em', ...style }}
    >
      <span className="sr-only">{ROLES.join(', ')}</span>
      <span aria-hidden="true" className="whitespace-nowrap" style={{ paddingBottom: '.14em', animation: softIn(startAt) }}>
        {ROLES[0]}
      </span>
    </p>
  )
}

export function NinaroHome({ selectedWork }: { selectedWork?: SelectedWork | null }) {
  // Sanity cards (up to six) fill the design's slots in order; with none published, the placeholder set.
  const cards = selectedWork?.cards ?? []
  const works: (typeof WORKS[number] & { image?: string; objectPosition?: string })[] = cards.length
    ? cards.map((c, i) => ({
        ...WORKS[i],
        title: c.title ?? WORKS[i].title,
        cat: c.label ?? '',
        href: c.href ?? WORKS[i].href,
        image: c.image,
        objectPosition: c.objectPosition,
      }))
    : WORKS
  const [menuOpen, setMenuOpen] = useState(false)
  const [hover, setHover] = useState<number | null>(null)
  // Which illustration is painted, held apart from whether it is visible: on mouse-out
  // `hover` clears immediately, so reading the src off it would swap the image mid-fade.
  const [ghostSrc, setGhostSrc] = useState<string>(SVG.marking.src)
  const [near, setNear] = useState(false)
  const [narrow, setNarrow] = useState(false)
  const [nudge, setNudge] = useState<readonly number[]>(() => CATS.map(() => 0))
  // Where the hover ghost sits: bottom-anchored just above the logo, capped to the room
  // between the top bar and the logo, and to the corridor the scattered labels leave open.
  const [ghostBox, setGhostBox] = useState<
    { bottom: number; maxHeight: number; maxWidth: number | null } | null
  >(null)
  // Pointer response (logo tilt, icon swell, hero depth) is written as CSS variables onto
  // these nodes from one frame, never React state: a mouse move re-renders nothing.
  const iconsRef = useRef<HTMLSpanElement | null>(null)
  const logoRef = useRef<HTMLDivElement | null>(null)
  const tiltRef = useRef<HTMLDivElement | null>(null)
  const wordmarkRef = useRef<HTMLDivElement | null>(null)
  // Parallax layers, moved directly from a scroll frame (no re-render per frame).
  const logoParRef = useRef<HTMLDivElement | null>(null)
  const wingsParRef = useRef<HTMLDivElement | null>(null)
  const farRef = useRef<HTMLDivElement | null>(null)
  const groundRef = useRef<HTMLDivElement | null>(null)
  const workRef = useRef<HTMLElement | null>(null)
  const dragonRef = useRef<HTMLDivElement | null>(null)
  const swordRef = useRef<HTMLDivElement | null>(null)
  // The thrown weapons, for the motes to answer. Refs are stable, so this list is too.
  const weapons = useMemo(() => [dragonRef, swordRef], [])
  // Clip layer for the work-section art; also the bounds the art can be thrown within.
  const artLayerRef = useRef<HTMLDivElement | null>(null)
  // Mouse/trackpad only: on touch a drag would fight the page scroll.
  const [canDrag, setCanDrag] = useState(false)
  // The Tattoo flower blooms while its link is hovered or focused.
  const [tattooHot, setTattooHot] = useState(false)
  const heroRef = useRef<HTMLElement | null>(null)
  const crestRef = useRef<HTMLDivElement | null>(null)
  const [reducedMotion, setReducedMotion] = useState(false)
  const menuBtnRef = useRef<HTMLButtonElement | null>(null)
  const layerRef = useRef<HTMLDivElement | null>(null)
  const { register, revealStyle } = useReveal()
  // Arriving via the page wipe mounts this page hidden, so the load sequence waits for
  // the panel to clear. Captured once at mount so it never re-triggers.
  const covered = useTransitionCovered()
  const [loadDelay] = useState(() => (covered ? REVEAL_CLEAR_DELAY : 0))
  const at = (t: number) => `${(loadDelay + t).toFixed(2)}s`
  // Logo hover (Play reveal, wing fade) holds off until the sequence has played out.
  const [loaded, setLoaded] = useState(false)
  // Home intro: a full page load only. Until it opens, the hero's entrance is held.
  const playIntro = useIntroOnce()
  const [heroGo, setHeroGo] = useState(!playIntro)
  const openHero = useCallback(() => setHeroGo(true), [])
  const nameRef = useRef<HTMLHeadingElement | null>(null)
  const rolesRef = useRef<HTMLParagraphElement | null>(null)
  // Play opens on the wordmark only (Play sits inside it); leaving closes it after
  // PLAY_LINGER, cancelled if the cursor comes back in time.
  const playTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const showPlay = useCallback(() => {
    if (playTimer.current) clearTimeout(playTimer.current)
    playTimer.current = null
    if (loaded) setNear(true)
  }, [loaded])
  const hidePlay = useCallback(() => {
    if (playTimer.current) clearTimeout(playTimer.current)
    playTimer.current = setTimeout(() => setNear(false), PLAY_LINGER)
  }, [])
  useEffect(
    () => () => {
      if (playTimer.current) clearTimeout(playTimer.current)
    },
    [],
  )
  const scrolled = useScrolled()
  // The hero's own logo covers the crest's job until most of the hero has scrolled away.
  const pastHero = useScrolled(() => window.innerHeight * 0.75)
  // The bar turns to night once the dusk section's faded-in ground is under it.
  const overNight = useScrolled(() => (workRef.current?.offsetTop ?? Infinity) + window.innerHeight * 0.3)

  // Below ~900px the scattered menu stacks into a centred column (same stagger).
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 899px)')
    const sync = () => setNarrow(mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])

  // Pointer response, in one listener and one frame: the logo tilt (cursor offset from the
  // logo centre, -1..1 per axis), the menu icons' swell (cursor distance to the icon
  // column, 1 touching to 0 at ICON_REACH) and the hero depth (cursor on the viewport,
  // -1..1). All reads come first, then all writes, as CSS variables on refs.
  // Touch devices only fire pointermove mid-drag, and the reduced-motion CSS cannot reach
  // values written from JS, so both are gated here. The tilt lands on an inner wrapper,
  // never on logoRef, whose box is the resting geometry the collision measure reads.
  // Held until the intro has handed off, so the crest it lands on is at rest.
  useEffect(() => {
    if (!heroGo) return
    if (!window.matchMedia('(hover: hover)').matches) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    let frame = 0
    let px = 0
    let py = 0
    const apply = () => {
      frame = 0
      const vw = window.innerWidth
      const vh = window.innerHeight
      const logo = logoRef.current?.getBoundingClientRect()
      const icons = iconsRef.current?.getBoundingClientRect()
      const away = window.scrollY > vh

      if (logo) {
        // Normalised against the viewport half-extent, so the tilt reads the same
        // whether the cursor crosses a laptop screen or an ultrawide.
        const gx = Math.max(-1, Math.min(1, (px - (logo.left + logo.width / 2)) / (vw / 2)))
        const gy = Math.max(-1, Math.min(1, (py - (logo.top + logo.height / 2)) / (vh / 2)))
        tiltRef.current?.style.setProperty('--nr-gx', gx.toFixed(3))
        tiltRef.current?.style.setProperty('--nr-gy', gy.toFixed(3))
      }
      if (icons) {
        const dx = Math.max(icons.left - px, 0, px - icons.right)
        const dy = Math.max(icons.top - py, 0, py - icons.bottom)
        const t = Math.max(0, 1 - Math.hypot(dx, dy) / ICON_REACH)
        iconsRef.current?.style.setProperty('--nr-icon', t.toFixed(3))
      }
      // Past the hero the depth layers settle back to rest.
      const nx = away ? 0 : (px / vw) * 2 - 1
      const ny = away ? 0 : (py / vh) * 2 - 1
      for (const el of [heroRef.current, farRef.current]) {
        el?.style.setProperty('--nr-dx', nx.toFixed(3))
        el?.style.setProperty('--nr-dy', ny.toFixed(3))
      }
    }
    const onMove = (e: PointerEvent) => {
      px = e.clientX
      py = e.clientY
      if (!frame) frame = requestAnimationFrame(apply)
    }

    window.addEventListener('pointermove', onMove, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', onMove)
    }
  }, [heroGo])

  useEffect(() => {
    if (!menuOpen) return
    const close = () => {
      setMenuOpen(false)
      setHover(null)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    // Anything that is not a menu label dismisses. The menu button is excluded: this
    // fires on pointerdown, so closing there would only be undone by the button's click.
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null
      if (!target) return
      if (target.closest('[data-nr-item]')) return
      if (menuBtnRef.current?.contains(target)) return
      close()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onPointerDown)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onPointerDown)
    }
  }, [menuOpen])

  const toggleMenu = () => {
    setHover(null)
    // The scattered labels live in the hero, so opening from further down the page
    // first glides back to the top, then opens once the hero is in view.
    if (menuOpen || window.scrollY < 4) {
      setMenuOpen((o) => !o)
      return
    }
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' })
    const start = performance.now()
    const wait = () => {
      if (window.scrollY < 4 || performance.now() - start > 1500) setMenuOpen(true)
      else requestAnimationFrame(wait)
    }
    requestAnimationFrame(wait)
  }

  // On narrow screens the stacked menu would sit on top of the logo, so the centre
  // cluster steps aside while it is open. Desktop keeps the logo visible as designed.
  const centreHidden = narrow && menuOpen

  useEffect(() => {
    const mq = window.matchMedia('(hover: hover) and (pointer: fine)')
    const sync = () => setCanDrag(mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])

  // Scroll parallax. Each layer's speed is relative to the page: 1 moves with it, 0 holds
  // still on screen. Transforms are written straight to the nodes once per frame.
  // Reduced motion skips the movement but still tracks the night's edge for the far
  // wings' colour, which is not motion.
  useEffect(() => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    // The dragon and sword are moved by the browser on the scroll itself where scroll
    // timelines exist (see .nr-scroll-par); per-frame JS lags the scroll by a frame, and
    // at the sword's speed that showed as a stutter. Elsewhere they stay on this path.
    const cssPar = CSS.supports('animation-timeline: scroll()')

    let frame = 0
    const apply = () => {
      frame = 0
      const vh = window.innerHeight
      // Phones get a gentler hero separation.
      const soft = window.innerWidth < 900 ? 0.6 : 1
      const set = (el: HTMLElement | null, y: number) => {
        if (el) el.style.transform = `translate3d(0, ${y.toFixed(1)}px, 0)`
      }

      const top = workRef.current?.getBoundingClientRect().top
      const far = farRef.current
      // The night's top edge, in px down the screen: the far wings turn beige below it.
      far?.style.setProperty('--nt', `${(top ?? vh * 2).toFixed(1)}px`)
      if (still) return

      // Hero: only while it is on screen.
      const hy = Math.min(window.scrollY, vh * 1.2)
      set(logoParRef.current, -hy * (PARALLAX.logo - 1) * soft)
      set(wingsParRef.current, hy * (1 - PARALLAX.wings) * soft)
      // Far plane: fixed to the screen, so it rises by its share of the hero scroll
      // (gentler on phones), shrinking slightly as if it recedes, then holds.
      far?.style.setProperty('--ey', `${(-hy * FAR_DRIFT * soft).toFixed(1)}px`)
      far?.style.setProperty('--es', (1 - (1 - FAR_RECEDE) * (hy / (vh * 1.2))).toFixed(4))

      if (top === undefined) return
      // The night's haze and shafts lag by shares of this.
      groundRef.current?.style.setProperty('--ny', `${top.toFixed(1)}px`)

      // Wings sink under the dusk section: as its ground rises past the middle of the
      // screen they fade and go out of focus, like something seen through deep water.
      const cover = Math.min(1, Math.max(0, (vh * 0.85 - top) / (vh * 0.55)))
      const sink = cover * cover * (3 - 2 * cover)
      const obscure = (el: HTMLElement | null, alpha: number) => {
        if (!el) return
        el.style.opacity = (1 - (1 - alpha) * sink).toFixed(3)
        el.style.filter = sink > 0.005 ? `blur(${(sink * SINK.blur).toFixed(2)}px)` : ''
      }
      obscure(wingsParRef.current, SINK.alpha)

      // Selected work. A layer at speed s lags the page by (1 - s) of the distance
      // scrolled past its anchor: both are anchored to the section entering at the
      // bottom, so they only drift down and never rise past the section's top edge.
      if (!cssPar) {
        set(dragonRef.current, (1 - PARALLAX.dragon) * (vh - top))
        set(swordRef.current, (1 - PARALLAX.sword) * (vh - top))
      }
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(apply)
    }

    // Scroll-timeline path: the same offset, (1 - s) * (vh - top), is linear in scrollY,
    // so it is set once as its values at the top (--p0) and bottom (--p1) of the page.
    // Only layout changes (resize, content height) need it measured again.
    const measure = () => {
      const work = workRef.current
      if (!work) return
      const vh = window.innerHeight
      const anchor = work.getBoundingClientRect().top + window.scrollY
      const max = Math.max(0, document.documentElement.scrollHeight - vh)
      const pairs: [HTMLElement | null, number][] = [
        [dragonRef.current, PARALLAX.dragon],
        [swordRef.current, PARALLAX.sword],
      ]
      for (const [el, speed] of pairs) {
        if (!el) continue
        const k = 1 - speed
        el.style.setProperty('--p0', `${(k * (vh - anchor)).toFixed(1)}px`)
        el.style.setProperty('--p1', `${(k * (vh - anchor + max)).toFixed(1)}px`)
      }
    }
    const layout = cssPar && !still ? new ResizeObserver(() => measure()) : null
    if (layout) {
      measure()
      layout.observe(document.body)
      window.addEventListener('resize', measure)
    }

    apply()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      cancelAnimationFrame(frame)
      layout?.disconnect()
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
    }
  }, [])

  useEffect(() => {
    if (!heroGo) return
    const id = setTimeout(() => setLoaded(true), (loadDelay + LOAD.done) * 1000)
    return () => clearTimeout(id)
  }, [loadDelay, heroGo])

  // Where the intro draws its crest and wordmark: over the hero's own, at rest. Offsets
  // from logoRef (which never moves) ignore the tilt and depth transforms above them, and
  // with the intro playing neither the crest nor the wordmark has an entrance offset.
  const measureIntro = useCallback((): IntroLayout | null => {
    const logo = logoRef.current
    const crest = crestRef.current
    const wordmark = wordmarkRef.current
    if (!logo || !crest || !wordmark) return null
    const lb = logo.getBoundingClientRect()
    return {
      crest: { left: lb.left + crest.offsetLeft, top: lb.top + crest.offsetTop, w: crest.offsetWidth },
      wordmark: { left: lb.left + wordmark.offsetLeft, top: lb.top + wordmark.offsetTop, w: wordmark.offsetWidth },
    }
  }, [])

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const sync = () => setReducedMotion(mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])

  // The scattered labels sit on a fixed percentage grid, so at some viewport sizes one
  // lands on the logo. Measure and push only the labels that actually collide outward;
  // the designed scatter is untouched wherever it already fits. Narrow screens stack the
  // menu and hide the centre cluster, so there is nothing to clear there.
  useEffect(() => {
    const GUTTER = 20
    const EDGE = 12
    const GHOST_GAP = 48

    const measure = () => {
      const logo = logoRef.current
      const layer = layerRef.current
      if (narrow || !logo || !layer) {
        setNudge((prev) => (prev.some((d) => d !== 0) ? CATS.map(() => 0) : prev))
        setGhostBox(null)
        return
      }

      const box = logo.getBoundingClientRect()
      const origin = layer.getBoundingClientRect()
      const next = CATS.map(() => 0)
      const labels: { i: number; left: number; right: number; top: number; bottom: number }[] = []

      layer.querySelectorAll<HTMLElement>('[data-nr-item]').forEach((el) => {
        // Offset geometry is the resting position: it ignores the transform, so a nudge
        // already applied — or one mid-transition — never feeds back into the next pass.
        const left = origin.left + el.offsetLeft - el.offsetWidth / 2
        const right = left + el.offsetWidth
        const top = origin.top + el.offsetTop - el.offsetHeight / 2
        const bottom = top + el.offsetHeight
        labels.push({ i: Number(el.dataset.nrItem), left, right, top, bottom })
        if (bottom <= box.top - GUTTER || top >= box.bottom + GUTTER) return
        if (right <= box.left - GUTTER || left >= box.right + GUTTER) return

        // Clear it past the nearer edge of the logo, then keep it inside the viewport.
        let dx =
          (left + right) / 2 < (box.left + box.right) / 2
            ? box.left - GUTTER - right
            : box.right + GUTTER - left
        if (left + dx < EDGE) dx = EDGE - left
        if (right + dx > window.innerWidth - EDGE) dx = window.innerWidth - EDGE - right
        next[Number(el.dataset.nrItem)] = Math.round(dx)
      })

      setNudge((prev) => (prev.every((d, i) => d === next[i]) ? prev : next))

      // Clear the logo vertically as well: pin the art's bottom edge GHOST_GAP above the
      // logo's top, and fit it into the band above. The band runs to the hero's top edge,
      // not the top bar's: the bar's items sit in the corners, clear of the centred art,
      // and its tall icon column would otherwise squeeze the band shut.
      const bandTop = origin.top + GUTTER
      const bandBottom = box.top - GHOST_GAP
      const bottom = Math.round(origin.bottom - box.top + GHOST_GAP)
      const maxHeight = Math.max(0, Math.round(bandBottom - bandTop))

      // Widest the art can be without reaching a label that shares its band. The art is
      // centred on the layer, so the tighter side sets a symmetric cap.
      const centre = origin.left + origin.width / 2
      let leftLimit = -Infinity
      let rightLimit = Infinity
      labels.forEach((l) => {
        const dx = next[l.i]
        if (l.bottom <= bandTop || l.top >= bandBottom) return
        if ((l.left + l.right) / 2 < centre) leftLimit = Math.max(leftLimit, l.right + dx)
        else rightLimit = Math.min(rightLimit, l.left + dx)
      })
      const half = Math.min(centre - leftLimit, rightLimit - centre) - GUTTER
      const maxWidth = Number.isFinite(half) ? Math.max(0, Math.round(half * 2)) : null

      setGhostBox((prev) =>
        prev && prev.bottom === bottom && prev.maxHeight === maxHeight && prev.maxWidth === maxWidth
          ? prev
          : { bottom, maxHeight, maxWidth },
      )
    }

    let frame = 0
    const schedule = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(measure)
    }

    schedule()
    // Web fonts land after first paint and change the label widths.
    document.fonts?.ready.then(schedule).catch(() => {})
    window.addEventListener('resize', schedule)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', schedule)
    }
  }, [narrow])

  return (
    <div
      className="nr-home relative min-h-screen overflow-x-hidden font-sans font-normal"
      style={{ background: PAPER, color: INK }}
    >
      {/* Grain — page level, above everything but the cursor and page transition */}
      <div
        aria-hidden="true"
        className="fixed inset-[-10%] z-[60] pointer-events-none"
        style={{
          opacity: 0.5,
          mixBlendMode: 'multiply',
          backgroundImage: GRAIN_URL,
        }}
      />

      {playIntro && (
        <HomeIntro
          measure={measureIntro}
          crestSrc={ART.ornament}
          crestLineSrc={SVG.crest.src}
          crestLineRatio={SVG.crest.ratio}
          crestShadow={CREST_SHADOW}
          wordmarkSrc={ART.ninaro}
          onOpen={openHero}
        />
      )}

      {/* ===== Hero ===== */}
      <section
        ref={heroRef}
        data-hold={heroGo ? undefined : ''}
        className="relative flex items-center justify-center h-screen min-h-[560px]"
      >
        {/* Top bar — fixed; compacts onto a paper band once the page scrolls. The bar
            itself lets clicks through so its box never blocks the content below. */}
        <div
          // items-start: the menu icon column grows tall on desktop, so top-aligning
          // keeps TATTOO near the top rather than centred on the column.
          className="pointer-events-none fixed left-0 right-0 top-0 z-30 flex items-start justify-between px-[34px]"
          style={{
            paddingTop: navBarPad(scrolled),
            translate: depth(DEPTH.bar),
            transition: `padding-top ${NAV_TRANSITION}, ${DEPTH_EASE}`,
          }}
        >
          <NavBand show={scrolled} dark={overNight} />
          <NavCrest compact show={pastHero && !menuOpen} />
          <button
            ref={menuBtnRef}
            type="button"
            onClick={toggleMenu}
            aria-label="Menu"
            aria-expanded={menuOpen}
            className="pointer-events-auto relative flex items-start gap-3 bg-transparent border-0 p-1.5 cursor-pointer"
            style={{ animation: `nr-bar-in .9s ${EASE} ${at(LOAD.bar)} both` }}
          >
            {/* Icon column, sized off the logo width to keep the design's proportion */}
            <span ref={iconsRef} className="relative block" aria-hidden="true">
              <FlowerStrip
                variant="purple"
                state={menuOpen ? 'open' : 'closed'}
                style={{
                  width: navIconWidth(scrolled),
                  transform: `scale(calc(1 + var(--nr-icon, 0) * ${ICON_GROW}))`,
                  transition: `width ${NAV_TRANSITION}, transform .5s ${EASE}`,
                }}
              />
            </span>
          </button>

          <a
            href="https://lineacruda.com"
            target="_blank"
            rel="noopener"
            className="pointer-events-auto relative flex items-center gap-3 p-1.5"
            style={{ animation: `nr-bar-in .9s ${EASE} ${at(LOAD.bar + 0.08)} both` }}
            onPointerEnter={() => setTattooHot(true)}
            onPointerLeave={() => setTattooHot(false)}
            onFocus={() => setTattooHot(true)}
            onBlur={() => setTattooHot(false)}
          >
            <span
              style={{
                fontFamily: 'var(--font-display)',
                fontWeight: 600,
                fontSize: '18px',
                color: overNight ? NIGHT_LABEL : MUTED,
                transition: `color ${NAV_TRANSITION}`,
              }}
            >
              Tattoo
            </span>
            <span className="block w-[26px]" aria-hidden="true">
              <FlowerIcon variant="purple" index={1} state={tattooHot ? 'hover' : 'closed'} />
            </span>
          </a>
        </div>

        {/* Centre cluster — hovering the wordmark reveals the game entry beside it */}
        <div
          className="relative z-20 flex items-center py-10"
          style={{
            gap: 'clamp(24px, 5vw, 76px)',
            opacity: centreHidden ? 0 : 1,
            pointerEvents: centreHidden ? 'none' : 'auto',
            transition: 'opacity .5s ease',
          }}
        >
          {/* Logo block */}
          <div
            ref={logoRef}
            className="relative text-center"
          >
            {/* Wings — outside the tilt plane so they stay still, and positioned out of
                flow so logoRef's box (read by the collision measure) is unchanged. */}
            {/* Wings parallax — trails the page, so the logo lifts away from them on scroll */}
            <div ref={wingsParRef} style={{ willChange: 'transform' }}>
            <div
              aria-hidden="true"
              style={{
                opacity: menuOpen ? 0.2 : near ? 0.3 : 0.9,
                translate: depth(DEPTH.wings),
                transition: `opacity .5s ease, ${DEPTH_EASE}`,
              }}
            >
              {/* Wings: static, inked in once along their lines. */}
              <div style={{ ...WING, right: WING_GAP, color: INK }}>
                <InkArt src={SVG.wingLeft.src} ratio={SVG.wingLeft.ratio} draw={{ ...WING_DRAW, delay: at(LOAD.wings) }} />
              </div>
              <div style={{ ...WING, left: WING_GAP, color: INK }}>
                <InkArt
                  src={SVG.wingRight.src}
                  ratio={SVG.wingRight.ratio}
                  draw={{ ...WING_DRAW, delay: at(LOAD.wings + LOAD.wingStagger) }}
                />
              </div>
            </div>
            </div>
            {/* Logo parallax — runs a touch ahead of the page so it pulls away from the wings */}
            <div ref={logoParRef} style={{ willChange: 'transform' }}>
            <div
              ref={tiltRef}
              style={{
                // Position is pinned; only the plane turns. rotateY(+x) pushes the right
                // edge back and rotateX(-y) the top, so the wordmark faces the cursor.
                // --nr-gx / --nr-gy are written by the pointer frame.
                transform:
                  `perspective(900px) ` +
                  `rotateX(calc(var(--nr-gy, 0) * ${-LOGO_TILT}deg)) ` +
                  `rotateY(calc(var(--nr-gx, 0) * ${LOGO_TILT}deg))`,
                translate: depth(DEPTH.logo),
                transition: `transform .5s ${EASE}, ${DEPTH_EASE}`,
                willChange: 'transform',
              }}
            >
              {/* Opera senza crest — sits inside the tilt plane so it turns with the
                  wordmark, and is width-matched to it (same clamp as the wordmark). After
                  the intro it is already in place, so it has no entrance of its own. */}
              <div style={{ animation: playIntro ? 'none' : `nr-crest-in 1.2s ${EASE} ${at(LOAD.crest)} both` }}>
              <div
                ref={crestRef}
                data-transition-crest
                className="relative mx-auto"
                style={{
                  width: LOGO_W,
                  marginBottom: 'clamp(10px, 1.5vw, 22px)',
                  filter: CREST_SHADOW,
                }}
              >
                <Image
                  src={ART.ornament}
                  alt=""
                  width={1192}
                  height={1328}
                  priority
                  className="block h-auto w-full"
                />
              </div>
              </div>
              <div
                ref={wordmarkRef}
                className="relative inline-block"
                // Play sits inside this wrapper, so hovering it counts as hovering the
                // wordmark; the linger covers the small gap between the two. After the
                // intro it is already in place, so it has no entrance of its own.
                onMouseEnter={showPlay}
                onMouseLeave={hidePlay}
                style={{
                  animation: playIntro ? 'none' : `nr-rise-in 1s ${EASE} ${at(LOAD.wordmark)} both`,
                  cursor: 'pointer',
                }}
              >
                {/* Game entry — the game itself is a later phase, so this goes nowhere yet */}
                <a
                  href="#game"
                  onClick={(e) => e.preventDefault()}
                  aria-label="Enter the game"
                  aria-hidden={!near}
                  tabIndex={near ? 0 : -1}
                  className="absolute top-1/2 z-[1] flex items-center gap-2.5 no-underline"
                  style={{
                    right: `calc(100% + ${PLAY_GAP})`,
                    cursor: 'pointer',
                    opacity: near ? 1 : 0,
                    transform: near ? 'translateY(-50%)' : 'translateY(calc(-50% + 8px))',
                    pointerEvents: near ? 'auto' : 'none',
                    transition: `opacity .55s ease, transform .7s ${EASE}`,
                  }}
                >
                  <span className="relative block shrink-0" style={{ width: PLAY_ROW_W, height: PLAY_ROW_H }}>
                    <FlowerStrip
                      variant="green"
                      state={near ? 'playing' : 'closed'}
                      className="absolute left-1/2 top-1/2 max-w-none"
                      style={{ width: PLAY_ROW_H, transform: 'translate(-50%, -50%) rotate(-90deg)' }}
                    />
                  </span>
                  <span
                    style={{
                      fontFamily: 'var(--font-sans)',
                      fontWeight: 400,
                      fontSize: PLAY_TEXT,
                      letterSpacing: '.08em',
                      color: MUTED,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    Play
                  </span>
                </a>
                <Image
                  src={ART.ninaro}
                  alt="NINARÒ"
                  width={1252}
                  height={463}
                  priority
                  className="block h-auto"
                  style={{ width: LOGO_W }}
                />
              </div>
            </div>
            </div>

            {/* Name and roles — out of flow, so logoRef's box (read by the collision
                measure) is unchanged. Desktop: under each wing, level with the crest's
                foot, name aligned to the left wing tip and roles to the right. Narrow:
                stacked, name above the crest and roles below the wordmark. */}
            <div
              className="absolute"
              style={
                narrow
                  ? { left: '50%', bottom: 'calc(100% + clamp(18px, 5vw, 32px))', transform: 'translateX(-50%)' }
                  : {
                      right: WING_GAP,
                      top: `calc(${LOGO_W} * 1.114)`,
                      width: `calc(${LOGO_W} * 1.75)`,
                      paddingLeft: `calc(${LOGO_W} * 0.04)`,
                      transform: 'translateY(-50%)',
                      textAlign: 'left',
                      translate: depth(DEPTH.wings),
                      transition: DEPTH_EASE,
                    }
              }
            >
              <HeroName
                startAt={playIntro ? AFTER_INTRO : loadDelay + LOAD.name}
                rootRef={nameRef}
                style={{
                  fontSize: narrow ? 'clamp(26px, 7.5vw, 40px)' : `calc(${LOGO_W} * 0.2)`,
                  textAlign: narrow ? 'center' : 'left',
                  opacity: menuOpen ? 0.15 : 1,
                  transition: 'opacity .5s ease',
                }}
              />
            </div>
            <div
              className="absolute"
              style={
                narrow
                  ? { left: '50%', top: 'calc(100% + clamp(14px, 4vw, 26px))', transform: 'translateX(-50%)' }
                  : {
                      left: WING_GAP,
                      top: `calc(${LOGO_W} * 1.114)`,
                      width: `calc(${LOGO_W} * 1.75)`,
                      paddingRight: `calc(${LOGO_W} * 0.1)`,
                      transform: 'translateY(-50%)',
                      translate: depth(DEPTH.wings),
                      transition: DEPTH_EASE,
                    }
              }
            >
              <HeroRoles
                startAt={playIntro ? AFTER_INTRO : loadDelay + LOAD.roles}
                rootRef={rolesRef}
                align={narrow ? 'center' : 'end'}
                style={{
                  fontSize: narrow ? 'clamp(18px, 5.2vw, 26px)' : `calc(${LOGO_W} * 0.21)`,
                  fontWeight: narrow ? 400 : 100,
                  opacity: menuOpen ? 0.15 : 1,
                  transition: 'opacity .5s ease',
                }}
              />
            </div>
          </div>

        </div>

        {/* Scattered menu layer */}
        <div
          ref={layerRef}
          className="absolute inset-0"
          style={{
            zIndex: menuOpen ? 25 : 5,
            pointerEvents: menuOpen ? 'auto' : 'none',
          }}
        >
          {/* Hover ghost — a background image, so no request fires for an unresolved value */}
          <div
            aria-hidden="true"
            className="absolute left-1/2 pointer-events-none"
            style={{
              width: 'min(46vh, 50vw)',
              height: 'min(46vh, 50vw)',
              ...(ghostBox
                ? {
                    bottom: ghostBox.bottom,
                    maxHeight: ghostBox.maxHeight,
                    ...(ghostBox.maxWidth !== null ? { maxWidth: ghostBox.maxWidth } : null),
                  }
                : { top: '50%' }),
              transform: ghostBox ? 'translateX(-50%)' : 'translate(-50%,-50%)',
              transformOrigin: ghostBox ? 'center bottom' : 'center',
              // The drawing is the mask and the ink fills it, so the ghost is the page's ink
              // rather than the file's black.
              background: INK,
              WebkitMaskImage: `url(${ghostSrc})`,
              maskImage: `url(${ghostSrc})`,
              WebkitMaskRepeat: 'no-repeat',
              maskRepeat: 'no-repeat',
              WebkitMaskPosition: ghostBox ? 'center bottom' : 'center',
              maskPosition: ghostBox ? 'center bottom' : 'center',
              WebkitMaskSize: 'contain',
              maskSize: 'contain',
              opacity: menuOpen && hover !== null ? 0.3 : 0,
              translate: depth(DEPTH.ghost),
              transition: `opacity .8s ease, ${DEPTH_EASE}`,
            }}
          />

          {CATS.map((c, i) => {
            const external = c.href.startsWith('http')
            const style: React.CSSProperties = {
              position: 'absolute',
              left: narrow ? '50%' : c.left,
              // Stacked: a 6% step tightens the column, and the 26% start keeps the
              // 9-item span (48%) centred in the hero.
              top: narrow ? `${26 + i * 6}%` : c.top,
              fontFamily: 'var(--font-display)',
              fontSize: 'clamp(19px, 1.9vw, 29px)',
              // Open enough to breathe while the script still joins; the hover widening
              // is the original gesture rescaled to this baseline, not a new one.
              letterSpacing: hover === i ? '.11em' : '.07em',
              fontWeight: 600,
              whiteSpace: 'nowrap',
              color: hover === i ? ACCENT : hover === null ? INK : DIMMED,
              transform:
                `translate(-50%,-50%) translateX(${nudge[i] ?? 0}px) ` +
                `rotate(${narrow ? 0 : c.rot}deg) translateY(${menuOpen ? '0px' : '8px'})`,
              opacity: menuOpen ? 1 : 0,
              transition:
                `opacity .7s ${EASE} ${i * MENU_STAGGER}ms, ` +
                `transform .9s ${EASE} ${i * MENU_STAGGER}ms, ` +
                `color .4s ease, letter-spacing .4s ease, ${DEPTH_EASE}`,
              translate: depth(labelDepth(i)),
            }
            const shared = {
              style,
              'data-nr-item': i,
              tabIndex: menuOpen ? 0 : -1,
              'aria-hidden': !menuOpen,
              onMouseEnter: () => {
                setHover(i)
                setGhostSrc(c.ghost)
              },
              onMouseLeave: () => setHover(null),
            }

            return external ? (
              <a key={c.label} href={c.href} target="_blank" rel="noopener" {...shared}>
                {c.label}
              </a>
            ) : (
              <TransitionLink key={c.label} href={c.href} {...shared}>
                {c.label}
              </TransitionLink>
            )
          })}
        </div>

        {/* Scroll cue */}
        <div
          className="absolute left-1/2 bottom-[34px] -translate-x-1/2 z-20 flex flex-col items-center gap-[9px]"
          style={{
            animation: `nr-rise-in 1.2s ease ${at(LOAD.cue)} both`,
            opacity: centreHidden ? 0 : undefined,
            transition: 'opacity .5s ease',
          }}
        >
          <span
            className="w-px h-[34px]"
            style={{
              background: `linear-gradient(to bottom, ${RULE}, transparent)`,
            }}
          />
        </div>

      </section>

      {/* ===== Far plane ===== A large, faint echo of the wings behind the whole page. Fixed to
          the screen: it drifts up with the hero (--ey), then holds while the page passes over
          it. Two copies swap at the night section's edge (--nt): plum ink on the paper, beige
          on the night. It sits over the night ground and under the art and the cards, whose
          glass blurs it as it passes behind them. */}
      <div
        ref={farRef}
        aria-hidden="true"
        data-hold={heroGo ? undefined : ''}
        className="pointer-events-none fixed inset-0 z-[22] overflow-hidden"
        style={{ '--nt': '200vh', '--ey': '0px', '--es': '1' } as React.CSSProperties}
      >
        {FAR_TONES.map((tone) => (
          <div
            key={tone.color}
            className="absolute inset-0"
            style={{ WebkitMaskImage: tone.mask, maskImage: tone.mask }}
          >
            <div className="absolute inset-0" style={{ transform: 'translate3d(0, var(--ey), 0) scale(var(--es))' }}>
              <div
                className="absolute left-1/2 top-1/2 flex items-center"
                style={{
                  gap: `calc(${LOGO_W} * 0.9)`,
                  transform: 'translate(-50%, -30%)',
                  translate: depth(PLANES.far.cursor),
                  transition: DEPTH_EASE,
                  color: tone.color,
                }}
              >
                {[SVG.wingLeft, SVG.wingRight].map((w, i) => (
                  <div
                    key={w.src}
                    className="shrink-0"
                    style={{
                      width: `calc(${LOGO_W} * 3.4)`,
                      opacity: menuOpen ? tone.alpha * 0.5 : tone.alpha,
                      transform: `translateY(${i ? 14 : 4}%) rotate(${i ? -7 : 7}deg)`,
                      // Out of focus, as a far layer should be. Static, so it rasterises once.
                      filter: 'blur(1.4px)',
                      transition: 'opacity .8s ease',
                    }}
                  >
                    <div style={{ animation: `nr-ink-bloom 3.2s cubic-bezier(.33,1,.68,1) ${at(LOAD.wings + 0.9)} both` }}>
                      <InkArt src={w.src} ratio={w.ratio} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* ===== Selected work ===== */}
      <section
        ref={workRef}
        // No stacking context of its own: its layers interleave with the page's fixed far
        // wings (z-22). Back to front: night ground 21 (over the hero's wings and logo at
        // 20, so they sink behind it), far wings 22, art 23, content 24 — all under the
        // menu labels (25), the top bar (30) and the grain (60).
        // Top padding: the night fade first, then the design's own top space.
        className="relative mx-auto max-w-[1500px]"
        style={{
          padding: `calc(${NIGHT_FADE} + clamp(40px, 5vw, 80px)) clamp(22px, 5vw, 84px) 130px`,
          color: NIGHT_TEXT,
        }}
      >
        {/* Night ground — full-bleed, fading in from the paper over NIGHT_FADE. */}
        <div
          ref={groundRef}
          aria-hidden="true"
          className="pointer-events-none absolute top-0 bottom-0 left-1/2 z-[21] w-screen -translate-x-1/2"
          style={{ background: NIGHT_GROUND }}
        >
          <NightAir fade={NIGHT_FADE} />
          {/* Source glow: a soft periwinkle light along the night's top edge, slowly
              swelling, so the motes rising out of it look lit from below. */}
          <div
            className="absolute inset-x-0"
            style={{
              top: `calc(${NIGHT_FADE} * .1)`,
              height: `calc(${NIGHT_FADE} * 1.2)`,
              background:
                'radial-gradient(ellipse 60% 55% at 50% 72%, rgba(142, 151, 192, .3), transparent 72%), ' +
                'radial-gradient(ellipse 30% 40% at 22% 78%, rgba(197, 200, 245, .14), transparent 70%), ' +
                'radial-gradient(ellipse 28% 38% at 80% 76%, rgba(197, 200, 245, .12), transparent 70%)',
              opacity: 0.7,
              animation: 'nr-shaft 12s ease-in-out -4s infinite',
            }}
          />
        </div>
        <MoteField
          region={workRef}
          layer={MOTES_FAR}
          fadeTop={nightFadePx}
          repel={weapons}
          repelStrength={0.5}
          rise={NIGHT_RISE}
          className="z-[21]"
        />

        {/* Background illustrations — full-bleed past the section's max width, clipped to
            its height, each drifting at its own speed (see the parallax effect). */}
        <div
          ref={artLayerRef}
          aria-hidden="true"
          className="pointer-events-none absolute top-0 bottom-0 left-1/2 z-[23] w-screen -translate-x-1/2 overflow-hidden"
          // Soft top edge: the beige art surfaces as the night comes in, instead of a hard cut.
          style={{
            WebkitMaskImage: `linear-gradient(to bottom, transparent calc(${NIGHT_FADE} * .3), #000 ${NIGHT_FADE})`,
            maskImage: `linear-gradient(to bottom, transparent calc(${NIGHT_FADE} * .3), #000 ${NIGHT_FADE})`,
          }}
        >
          <div
            ref={dragonRef}
            className="nr-scroll-par absolute"
            style={{ top: 'clamp(40px, 6vw, 110px)', left: '-4vw', width: '40vw', willChange: 'transform' }}
          >
            {/* Drag sits inside the parallax node: the scroll effect writes that node's
                transform directly, so the two offsets add instead of overwriting. */}
            <DragArt src={SVG.dragon.src} bounds={artLayerRef} bounce="viewport" enabled={canDrag} calm={reducedMotion} opacity={0.2}
              hint
              glint={<Glint src={SVG.dragon.src} period={11} delay={3} />}
            >
              <InkArt src={SVG.dragon.src} ratio={SVG.dragon.ratio} style={{ color: PAPER }} />
            </DragArt>
          </div>
          <div
            ref={swordRef}
            className="nr-scroll-par absolute top-0"
            style={{ right: '-4vw', height: narrow ? '60vh' : '90vh', willChange: 'transform' }}
          >
            <DragArt
              src={SVG.sword.src}
              bounds={artLayerRef}
              bounce="viewport"
              enabled={canDrag}
              calm={reducedMotion}
              opacity={0.22}
              hint
              className="h-full"
              glint={<Glint src={SVG.sword.src} period={14} delay={8.5} />}
            >
              <InkArt src={SVG.sword.src} ratio={SVG.sword.ratio} fit="height" style={{ color: PAPER }} />
            </DragArt>
          </div>
        </div>

        <MoteField
          region={workRef}
          layer={MOTES_MID}
          fadeTop={nightFadePx}
          repel={weapons}
          rise={NIGHT_RISE}
          className="z-[23]"
        />

        <div
          ref={register(0)}
          data-reveal-index={0}
          className="relative z-[24] flex items-baseline gap-[18px]"
          style={{ marginBottom: 'clamp(38px, 5vw, 70px)', ...revealStyle(0, 1.1, 22) }}
        >
          {/* Glass behind the text: whatever passes behind blurs, as through frosted glass */}
          <span aria-hidden="true" className="pointer-events-none absolute -inset-x-8 -inset-y-6 -z-10" style={GLASS_HAZE} />
          <h2
            className="m-0"
            style={{
              fontFamily: 'var(--font-sans)',
              fontSize: 'clamp(32px, 3.4vw, 46px)',
              fontWeight: 500,
              letterSpacing: '.04em',
              textTransform: 'uppercase',
              color: NIGHT_TEXT,
            }}
          >
            {selectedWork?.heading ?? 'Selected work'}
          </h2>
          <span
            className="flex-1 h-px"
            style={{ background: `linear-gradient(to right, ${NIGHT_RULE} 0 60%, transparent)` }}
          />
          <span style={{ fontSize: '10.5px', letterSpacing: '.24em', textTransform: 'uppercase', color: NIGHT_LABEL }}>
            {selectedWork?.years ?? '2021 — 2026'}
          </span>
        </div>

        <div
          className="relative z-[24] grid grid-cols-12"
          style={{ gap: 'clamp(20px, 3vw, 56px) clamp(20px, 2.6vw, 44px)' }}
        >
          {works.map((w, i) => (
            <div
              key={i}
              ref={register(i + 1)}
              data-reveal-index={i + 1}
              className={`col-span-12 min-[640px]:col-span-6 ${w.span}`}
              style={{ marginTop: w.mt, ...revealStyle(i + 1, 1.2, 30, w.delay) }}
            >
              <TransitionLink href={w.href} className="group block">
                {/* Frame stays an empty placeholder until a card image is set in Sanity */}
                <div
                  className="relative overflow-hidden"
                  style={{ aspectRatio: w.ratio, ...GLASS_FRAME }}
                >
                  {w.image && (
                    <Image
                      src={w.image}
                      alt={w.title}
                      fill
                      sizes="(max-width: 640px) 100vw, (max-width: 900px) 50vw, 60vw"
                      className="object-cover"
                      style={{ objectPosition: w.objectPosition }}
                    />
                  )}
                </div>
                <div className="relative flex items-baseline justify-between gap-4 pt-[13px]">
                  <span aria-hidden="true" className="pointer-events-none absolute -inset-x-6 -bottom-4 top-0 -z-10" style={GLASS_HAZE} />
                  <span
                    className="transition-colors duration-300 group-hover:text-[#C5C8F5]"
                    style={{
                      fontFamily: 'var(--font-sans)',
                      fontWeight: 500,
                      fontSize: '28px',
                      letterSpacing: '.05em',
                      textTransform: 'uppercase',
                    }}
                  >
                    {w.title}
                  </span>
                  <span style={{ fontSize: '10px', letterSpacing: '.2em', textTransform: 'uppercase', color: NIGHT_LABEL }}>
                    {w.cat}
                  </span>
                </div>
              </TransitionLink>
            </div>
          ))}
        </div>

        <div
          ref={register(works.length + 1)}
          data-reveal-index={works.length + 1}
          className="relative z-[24] flex flex-wrap items-center justify-between gap-6 pt-[26px]"
          style={{
            marginTop: 'clamp(70px, 9vw, 140px)',
            borderTop: `1px solid ${NIGHT_RULE}`,
            ...revealStyle(works.length + 1, 1.1, 22),
          }}
        >
          {/* Glass behind the text: whatever passes behind blurs, as through frosted glass */}
          <span aria-hidden="true" className="pointer-events-none absolute -inset-x-8 -inset-y-6 -z-10" style={GLASS_HAZE} />
          <Image
            src={ART.ninaro}
            alt="NINARÒ"
            width={1252}
            height={463}
            className="block h-auto"
            style={{ width: 'clamp(78px, 8vw, 104px)' }}
          />
          <div className="flex gap-7">
            <TransitionLink href="/bio-contact" className="hover:text-[#C5C8F5]" style={MICRO}>
              About
            </TransitionLink>
            <TransitionLink href="/shop" className="hover:text-[#C5C8F5]" style={MICRO}>
              Shop
            </TransitionLink>
            <a
              href="https://lineacruda.com"
              target="_blank"
              rel="noopener"
              className="hover:text-[#C5C8F5]"
              style={MICRO}
            >
              Tattoos ↗
            </a>
          </div>
        </div>

        {/* Near plane: large out-of-focus motes in front of the cards */}
        <MoteField
          region={workRef}
          layer={MOTES_NEAR}
          fadeTop={nightFadePx}
          repel={weapons}
          repelStrength={0.5}
          className="z-[24]"
        />
      </section>
    </div>
  )
}

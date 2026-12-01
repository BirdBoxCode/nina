'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import type { SelectedWork } from '@/lib/sanity/queries'
import {
  animate,
  motion,
  useDragControls,
  useMotionValue,
  useScroll,
  useSpring,
  useTransform,
  useVelocity,
} from 'framer-motion'
import { TransitionLink, useTransitionCovered, REVEAL_CLEAR_DELAY } from '@/components/PageTransition'
import { NavBand, NavCrest, NAV_TRANSITION, navBarPad, navIconWidth, useScrolled } from '@/components/SideNav'
import { INK_RGB, PALETTE, PIGMENT } from '@/lib/palette'
import { MoteField, NightAir, type MoteLayer, type MoteRise } from '@/components/NightAtmosphere'
import { HomeIntro, useIntroOnce, type IntroLayout } from '@/components/HomeIntro'
import { InkArt } from '@/components/InkArt'
import { FlowerIcon, FlowerStrip } from '@/components/FlowerIcon'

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

/* Selected work: a pinned strip on night violet, faded in from the paper so the hero's
   wings sink behind it. Light text and beige line art on top; the cards slide sideways
   while the band holds still. */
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
/* Card frames: frameNight as a solid fill, with a faint lit top edge and rim, and a soft
   drop shadow so the cards lift off the night. */
const NIGHT_FRAME: React.CSSProperties = {
  background: PIGMENT.frameNight,
  boxShadow:
    'inset 0 1px 0 rgba(246, 243, 236, .08), inset 0 0 0 1px rgba(197, 200, 245, .07), 0 26px 50px -20px rgba(20, 19, 34, .6)',
}
/* NIGHT_FADE in px, for the canvas motes. */
const nightFadePx = () => Math.min(420, Math.max(220, window.innerHeight * 0.38))

/* Glowing motes in two depth planes on the night. Further back: smaller, dimmer, slower
   on scroll. Colours: lavenderMist and sageMist. */
const MOTE_COLORS = ['197, 200, 245', '197, 200, 245', '203, 204, 188']
const MOTES_FAR: MoteLayer = {
  count: 22, narrowCount: 10, size: [7, 14], alpha: [0.35, 0.75], rise: [4, 9],
  sway: 8, parallax: 0.15, soft: 0.35, colors: MOTE_COLORS, glow: true, flare: 0.5,
}
const MOTES_MID: MoteLayer = {
  count: 12, narrowCount: 6, size: [11, 22], alpha: [0.5, 1], rise: [8, 16],
  sway: 14, parallax: 0.45, soft: 0.1, colors: MOTE_COLORS, glow: true, flare: 1,
}
/* Far and mid motes rise on out of the night into the paper above as soft periwinkle-
   violet haze (no core), thinning out within 200px past the visible edge. */
const NIGHT_RISE: MoteRise = { above: 200, color: '120, 125, 178', alpha: 0.9 }

/* Selected work carousel: the subpages' (components/ArtGallery.tsx) top row, one row of
   large centred cards that steps left and right and loops. Same timing and easing. */
const CAROUSEL = { stepS: 0.8, reducedS: 0.25, ease: 'cubic-bezier(.45,.05,.2,1)', dragStep: 50, skewMax: 4 }
/* Sideways trackpad swipes: one step each. A swipe needs this much scroll per event to
   start (`min`), or to count as new while the last one's momentum is still running
   (`fresh`). Never two steps within `settleMs`; with no events for `quietMs` the next
   swipe is always new. */
const SWIPE = { min: 12, fresh: 14, settleMs: 350, quietMs: 260 }
/* The subpages' button paper and ink. */
const CAROUSEL_BTN_INK = '#2E3352'
/* The bull, in the section's bottom-right corner behind the cards. It drifts this far
   across the whole row of works, gliding with the cards' step. */
const BULL = { src: '/images/assets/art/bull.webp', w: 3150, h: 2066, opacity: 0.2, drift: '4vw' }
/* Wings sinking under the strip: at full cover they keep this much opacity. */
const SINK_ALPHA = 0.25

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
          opacity: opacity === undefined ? undefined : artOpacity,
          transition: 'opacity .4s ease',
          pointerEvents: lifted ? 'auto' : 'none',
          cursor: lifted ? (held ? 'grabbing' : 'grab') : undefined,
          touchAction: 'none',
        }}
      >
        {children}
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
 */
const WORKS = [
  { title: 'Uroboro', cat: 'Murals', href: '/walls' },
  { title: 'Notte Chiara', cat: 'Paintings', href: '/paintings' },
  { title: 'Drago', cat: 'Illustration', href: '/illustration' },
  { title: 'Soglia', cat: 'Installations', href: '/installations' },
  { title: 'Scena Viva', cat: 'Stage design', href: '/stage-design' },
  { title: 'Do Your Own', cat: 'Workshops', href: '/workshops' },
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

/* --- Selected work carousel --- */

type WorkCard = { title: string; cat: string; href: string; image?: string; objectPosition?: string }

/**
 * The subpages' carousel top row (components/ArtGallery.tsx), on the night: one large
 * centred card with its neighbours peeking in, stepped by the Previous / Next buttons,
 * the dots, a drag or swipe, a sideways trackpad scroll or the arrow keys. Cards are
 * rendered three times over so the row loops; the index folds back unseen once a glide
 * settles. A peeking card centres on click; the centred one opens its page.
 * Swipes and drags are taken anywhere in `area` (the whole section), not just the row.
 */
function WorkCarousel({
  works,
  reduced,
  onStep,
  label,
  area,
  skip,
}: {
  works: WorkCard[]
  reduced: boolean
  /** The current work (0..n-1), for the art that drifts with the row. */
  onStep: (i: number) => void
  label: string
  /** Where a sideways swipe, trackpad scroll or drag steps the carousel. */
  area: React.RefObject<HTMLElement | null>
  /** Presses starting in here are left alone (the throwable art). */
  skip?: React.RefObject<HTMLElement | null>
}) {
  const n = works.length
  const [index, setIndex] = useState(0)
  const [instant, setInstant] = useState(false)
  const [drag, setDrag] = useState(0)
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Scroll-speed tilt, as on the subpages.
  const { scrollY } = useScroll()
  const velocity = useVelocity(scrollY)
  const smooth = useSpring(velocity, { stiffness: 320, damping: 55 })
  const skew = useTransform(smooth, [-2400, 0, 2400], [CAROUSEL.skewMax, 0, -CAROUSEL.skewMax], { clamp: true })

  // Arriving via the wipe, the page mounts hidden: hold the rise-in until it clears.
  const covered = useTransitionCovered()
  const [entryDelay] = useState(() => (covered ? REVEAL_CLEAR_DELAY : 0.1))

  const current = ((index % n) + n) % n
  useEffect(() => {
    onStep(current)
  }, [current, onStep])

  const go = useCallback(
    (delta: number) => {
      if (!delta) return
      // Never run more than one lap out of the middle copy, however fast the clicks.
      setIndex((i) => (i + delta < -n + 1 || i + delta > 2 * n - 2 ? i : i + delta))
    },
    [n],
  )

  // Once a glide has finished, fold the index back into range with transitions off.
  useEffect(() => {
    if (index >= 0 && index < n) return
    if (settleTimer.current) clearTimeout(settleTimer.current)
    settleTimer.current = setTimeout(() => {
      setInstant(true)
      setIndex((i) => ((i % n) + n) % n)
      requestAnimationFrame(() => requestAnimationFrame(() => setInstant(false)))
    }, (reduced ? CAROUSEL.reducedS : CAROUSEL.stepS) * 1000 + 30)
    return () => {
      if (settleTimer.current) clearTimeout(settleTimer.current)
    }
  }, [index, n, reduced])

  // Sideways trackpad scroll and drag / swipe, anywhere in `area`. Native listeners: the
  // wheel one must be able to claim the event (and stop the browser's swipe-back), and the
  // area is the parent section, outside this component. The section's `touch-action:
  // pan-y` leaves vertical page scrolling to the browser.
  const dragged = useRef(false)
  useEffect(() => {
    const el = area.current
    if (!el) return
    let locked = false
    let unlock: ReturnType<typeof setTimeout> | null = null
    // Since the last step: when it was, its direction, the strongest scroll amount seen, and
    // the weakest seen after that peak.
    let lastStep = 0
    let dir = 0
    let peak = 0
    let trough = 0
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return
      e.preventDefault()
      // Momentum keeps firing after the fingers lift; hold the lock until it dies down.
      if (unlock) clearTimeout(unlock)
      unlock = setTimeout(() => (locked = false), SWIPE.quietMs)
      const mag = Math.abs(e.deltaX)
      const d = e.deltaX > 0 ? 1 : -1
      if (locked) {
        // A new swipe can start before the last one's momentum has died down (macOS sends
        // it for 1-2s). Momentum only ever fades, so a swipe shows as the amount climbing
        // back up after fading to half its peak, or as a turn the other way.
        if (mag > peak) {
          peak = mag
          trough = mag
        } else trough = Math.min(trough, mag)
        const fresh =
          performance.now() - lastStep > SWIPE.settleMs &&
          mag >= SWIPE.fresh &&
          (d !== dir || (trough <= peak * 0.5 && mag >= trough * 2))
        if (!fresh) return
      } else if (mag < SWIPE.min) return
      locked = true
      lastStep = performance.now()
      dir = d
      peak = mag
      trough = mag
      go(d)
    }

    let start: { x: number; t: number; id: number } | null = null
    const onDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      if (skip?.current && e.target instanceof Node && skip.current.contains(e.target)) return
      start = { x: e.clientX, t: performance.now(), id: e.pointerId }
      dragged.current = false
    }
    const onMove = (e: PointerEvent) => {
      if (!start || start.id !== e.pointerId) return
      const dx = e.clientX - start.x
      if (!dragged.current && Math.abs(dx) > 6) {
        dragged.current = true
        el.setPointerCapture(e.pointerId)
      }
      if (dragged.current) setDrag(dx)
    }
    const onEnd = (e: PointerEvent) => {
      if (!start || start.id !== e.pointerId) return
      const st = start
      start = null
      if (!dragged.current) return
      const dx = e.clientX - st.x
      const speed = Math.abs(dx) / Math.max(1, performance.now() - st.t)
      setDrag(0)
      if (Math.abs(dx) > CAROUSEL.dragStep || speed > 0.5) go(dx < 0 ? 1 : -1)
      // The click that follows is swallowed below; clear the flag after it.
      setTimeout(() => (dragged.current = false), 0)
    }
    // A drag that ends over a link (a card, the footer) must not open it.
    const onClick = (e: MouseEvent) => {
      if (!dragged.current) return
      e.preventDefault()
      e.stopPropagation()
    }

    el.addEventListener('wheel', onWheel, { passive: false })
    el.addEventListener('pointerdown', onDown)
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerup', onEnd)
    el.addEventListener('pointercancel', onEnd)
    el.addEventListener('click', onClick, true)
    return () => {
      el.removeEventListener('wheel', onWheel)
      el.removeEventListener('pointerdown', onDown)
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerup', onEnd)
      el.removeEventListener('pointercancel', onEnd)
      el.removeEventListener('click', onClick, true)
      if (unlock) clearTimeout(unlock)
    }
  }, [area, skip, go])

  // A drag never counts as a click; a peeking card centres instead of opening.
  const pick = (offset: number, e: React.MouseEvent) => {
    if (dragged.current || offset !== 0) {
      e.preventDefault()
      if (!dragged.current) go(offset)
    }
  }

  const at = n + index
  const tripled = [...works, ...works, ...works]
  const duration = instant || drag !== 0 ? 0 : reduced ? CAROUSEL.reducedS : CAROUSEL.stepS

  return (
    <section
      aria-roledescription="carousel"
      aria-label={label}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') go(1)
        else if (e.key === 'ArrowLeft') go(-1)
      }}
      className="group/carousel relative w-full overflow-x-clip outline-none [--g:clamp(14px,1.7vw,24px)] [--tw:min(64vw,1000px)] max-md:[--tw:86vw]"
    >
      <div className="relative [--cw:var(--tw)]">
        {/* Rise-in on first view, carrying the scroll lean, then settle. */}
        <motion.div
          initial={reduced ? false : { opacity: 0, y: 110, skewY: -CAROUSEL.skewMax }}
          whileInView={{ opacity: 1, y: 0, skewY: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.95, ease: [0.16, 1, 0.3, 1], delay: entryDelay }}
        >
          <motion.div style={{ skewY: reduced ? 0 : skew }}>
            <div
              className="flex"
              style={{
                gap: 'var(--g)',
                paddingLeft: 'calc(50% - var(--tw) / 2)',
                transform: `translate3d(calc(${-at} * (var(--cw) + var(--g)) + ${drag.toFixed(1)}px), 0, 0)`,
                transition: duration ? `transform ${duration}s ${CAROUSEL.ease}` : 'none',
                willChange: 'transform',
              }}
            >
              {tripled.map((w, r) => (
                <div
                  key={r}
                  className="shrink-0"
                  style={{ width: 'var(--cw)' }}
                  // Off-screen cards stay out of the tab order; the peeking neighbours stay live.
                  inert={Math.abs(r - at) > 1}
                >
                  <TransitionLink href={w.href} className="group block" draggable={false} onClick={(e) => pick(r - at, e)}>
                    <div className="relative aspect-[4/5] w-full overflow-hidden md:aspect-[16/9]" style={NIGHT_FRAME}>
                      {w.image && (
                        <>
                          <Image
                            src={w.image}
                            alt={w.title}
                            fill
                            draggable={false}
                            sizes="(max-width: 768px) 86vw, 1000px"
                            className="object-cover transition-transform duration-[900ms] ease-out group-hover:scale-[1.04]"
                            style={{ objectPosition: w.objectPosition }}
                          />
                          <div className="absolute inset-0 bg-black/0 transition-colors duration-500 group-hover:bg-black/10" />
                        </>
                      )}
                    </div>
                    <div className="mt-4 flex items-baseline justify-between">
                      <h3 className="m-0 text-[11px] font-normal uppercase tracking-[0.28em]" style={{ color: NIGHT_TEXT }}>
                        {w.title}
                      </h3>
                      <span className="text-[10px] uppercase tracking-[0.22em]" style={{ color: NIGHT_LABEL }}>
                        {w.cat}
                      </span>
                    </div>
                  </TransitionLink>
                </div>
              ))}
            </div>
          </motion.div>
        </motion.div>

        {/* Previous / next: desktop, shown while the carousel is hovered or focused. */}
        {[-1, 1].map((dir) => (
          <button
            key={dir}
            type="button"
            aria-label={dir < 0 ? 'Previous' : 'Next'}
            onClick={() => go(dir)}
            className={
              'absolute top-[calc(min(64vw,1000px)*9/32)] z-10 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full ' +
              'opacity-0 transition-opacity duration-300 group-hover/carousel:opacity-100 focus-visible:opacity-100 md:flex ' +
              (dir < 0 ? 'left-[calc(50%_-_min(32vw,500px)_-_22px)]' : 'right-[calc(50%_-_min(32vw,500px)_-_22px)]')
            }
            style={{ background: 'rgba(239, 235, 226, .9)', color: CAROUSEL_BTN_INK, boxShadow: '0 2px 14px rgba(20, 19, 34, .3)' }}
          >
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
              <path
                d={dir < 0 ? 'M9 2 4 7l5 5' : 'M5 2l5 5-5 5'}
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        ))}
      </div>

      {/* Dots: the current one stretches into a pill. */}
      <div className="mt-10 flex items-center justify-center gap-2.5">
        {works.map((_, i) => (
          <button
            key={i}
            type="button"
            aria-label={`Go to work ${i + 1}`}
            aria-current={i === current ? 'true' : undefined}
            onClick={() => {
              // The short way round the loop.
              let d = i - current
              if (d > n / 2) d -= n
              if (d < -n / 2) d += n
              go(d)
            }}
            className="h-2 rounded-full transition-all duration-500"
            style={{ width: i === current ? 26 : 8, background: NIGHT_TEXT, opacity: i === current ? 0.85 : 0.25 }}
          />
        ))}
      </div>
    </section>
  )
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
  const workRef = useRef<HTMLElement | null>(null)
  // Selected work: the night ground (for the haze's --ny), the art layer (the bounds the
  // bull can be thrown within), and the carousel's current work (the bull drifts with it).
  const groundRef = useRef<HTMLDivElement | null>(null)
  const artLayerRef = useRef<HTMLDivElement | null>(null)
  const [workStep, setWorkStep] = useState(0)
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
  // The bar turns to night once the dusk section's faded-in ground is under it.
  const overNight = useScrolled(() => (workRef.current?.offsetTop ?? Infinity) + window.innerHeight * 0.3)
  const pastHero = useScrolled(() => window.innerHeight * 0.75)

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
      heroRef.current?.style.setProperty('--nr-dx', nx.toFixed(3))
      heroRef.current?.style.setProperty('--nr-dy', ny.toFixed(3))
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

  // Scroll: the hero's parallax and the wings sinking under Selected work, written once
  // per frame. Reduced motion: no movement.
  useEffect(() => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    let frame = 0
    const apply = () => {
      frame = 0
      // The haze drifts against the night's edge (colour, not motion: runs under reduced motion too).
      const top = workRef.current?.getBoundingClientRect().top
      if (top !== undefined) groundRef.current?.style.setProperty('--ny', `${top.toFixed(1)}px`)
      if (still) return
      const vh = window.innerHeight
      // Phones get a gentler hero separation.
      const soft = window.innerWidth < 900 ? 0.6 : 1
      const set = (el: HTMLElement | null, y: number) => {
        if (el) el.style.transform = `translate3d(0, ${y.toFixed(1)}px, 0)`
      }

      // Hero: only while it is on screen.
      const hy = Math.min(window.scrollY, vh * 1.2)
      set(logoParRef.current, -hy * (PARALLAX.logo - 1) * soft)
      set(wingsParRef.current, hy * (1 - PARALLAX.wings) * soft)

      // Wings sink under the strip: as it rises past the middle of the screen they fade.
      if (top !== undefined && wingsParRef.current) {
        const cover = Math.min(1, Math.max(0, (vh * 0.85 - top) / (vh * 0.55)))
        const sink = cover * cover * (3 - 2 * cover)
        wingsParRef.current.style.opacity = (1 - (1 - SINK_ALPHA) * sink).toFixed(3)
      }
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(apply)
    }

    const onResize = () => schedule()

    apply()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', onResize)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', onResize)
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
      className="nr-home relative min-h-screen overflow-x-clip font-sans font-normal"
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

      {/* ===== Selected work ===== On night violet faded in from the paper, so the hero's
          wings sink behind it. The works step left and right in the subpages' carousel; the
          bull rests in the bottom-right corner behind them. Over the hero (z-21). */}
      <section
        ref={workRef}
        // The whole section takes the carousel's sideways swipes; vertical scroll stays native.
        className="relative z-[21] select-none [touch-action:pan-y]"
        style={{ paddingTop: `calc(${NIGHT_FADE} + clamp(40px, 5vw, 80px))`, color: NIGHT_TEXT }}
      >
        {/* Night ground, fading in from the paper over NIGHT_FADE. */}
        <div ref={groundRef} aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ background: NIGHT_GROUND }}>
          <NightAir fade={NIGHT_FADE} />
          {/* Source glow: a soft periwinkle light along the night's top edge, slowly
              swelling, so the motes rising out of it look lit from below. */}
          <div
            className="absolute inset-x-0"
            style={{
              top: `calc(${NIGHT_FADE} * .1)`,
              height: `calc(${NIGHT_FADE} * 2)`,
              background:
                'radial-gradient(ellipse 60% 33% at 50% 43.2%, rgba(142, 151, 192, .3), transparent 72%), ' +
                'radial-gradient(ellipse 30% 24% at 22% 46.8%, rgba(197, 200, 245, .14), transparent 70%), ' +
                'radial-gradient(ellipse 28% 22.8% at 80% 45.6%, rgba(197, 200, 245, .12), transparent 70%)',
              opacity: 0.7,
              animation: 'nr-shaft 12s ease-in-out -4s infinite',
            }}
          />
        </div>
        <MoteField region={workRef} layer={MOTES_FAR} fadeTop={nightFadePx} rise={NIGHT_RISE} />

        {/* Beige bull, bottom-right, behind the cards. */}
        <div ref={artLayerRef} aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-clip">
          <div
            className="absolute bottom-0"
            style={{
              right: '-2vw',
              width: narrow ? '80vw' : '42vw',
              transform: reducedMotion
                ? undefined
                : `translate3d(calc(${BULL.drift} * ${(-workStep / Math.max(1, works.length - 1)).toFixed(3)}), 0, 0)`,
              transition: `transform ${CAROUSEL.stepS}s ${CAROUSEL.ease}`,
              willChange: 'transform',
            }}
          >
            <DragArt src={BULL.src} bounds={artLayerRef} bounce="viewport" enabled={canDrag} calm={reducedMotion} opacity={BULL.opacity} hint>
              <Image src={BULL.src} alt="" width={BULL.w} height={BULL.h} sizes="(max-width: 900px) 80vw, 42vw" className="block h-auto w-full" draggable={false} />
            </DragArt>
          </div>
        </div>

        <MoteField region={workRef} layer={MOTES_MID} fadeTop={nightFadePx} rise={NIGHT_RISE} />

        <div
          ref={register(0)}
          data-reveal-index={0}
          className="relative mx-auto flex max-w-[1500px] items-baseline gap-[18px]"
          style={{ padding: '0 clamp(22px, 5vw, 84px)', marginBottom: 'clamp(38px, 5vw, 70px)', ...revealStyle(0, 1.1, 22) }}
        >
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
          <span className="flex-1 h-px" style={{ background: `linear-gradient(to right, ${NIGHT_RULE} 0 60%, transparent)` }} />
          <span style={{ fontSize: '10.5px', letterSpacing: '.24em', textTransform: 'uppercase', color: NIGHT_LABEL }}>
            {selectedWork?.years ?? '2021 — 2026'}
          </span>
        </div>

        <WorkCarousel
          works={works}
          reduced={reducedMotion}
          onStep={setWorkStep}
          label={selectedWork?.heading ?? 'Selected work'}
          area={workRef}
          skip={artLayerRef}
        />

        <div
          ref={register(works.length + 1)}
          data-reveal-index={works.length + 1}
          className="relative mx-auto flex max-w-[1500px] flex-wrap items-center justify-between gap-6 pt-[26px]"
          style={{
            margin: 'clamp(60px, 8vw, 120px) clamp(22px, 5vw, 84px) 0',
            paddingBottom: '60px',
            borderTop: `1px solid ${NIGHT_RULE}`,
            ...revealStyle(works.length + 1, 1.1, 22),
          }}
        >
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
            <a href="https://lineacruda.com" target="_blank" rel="noopener" className="hover:text-[#C5C8F5]" style={MICRO}>
              Tattoos ↗
            </a>
          </div>
        </div>
      </section>
    </div>
  )
}

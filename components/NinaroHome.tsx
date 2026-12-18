'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import dynamic from 'next/dynamic'
import type { SelectedWork } from '@/lib/sanity/queries'
import { TransitionLink, useTransitionCovered, HOME_CLEAR_DELAY } from '@/components/PageTransition'
import { SidePanel, NavBand, NavCrest, NAV_TRANSITION, navBarPad, navIconWidth, useScrolled } from '@/components/SideNav'
import { INK_RGB, PALETTE, PIGMENT } from '@/lib/palette'
import { HomeIntro, useIntroOnce, type IntroLayout } from '@/components/HomeIntro'
import { InkArt } from '@/components/InkArt'
import { FlowerStrip } from '@/components/FlowerIcon'

/* The crest and wordmark as real 3D objects (the "gummy" look), with a clear coat that
   catches a light following the cursor; on touch the light wanders on its own. WebGL, so
   client only. The flat PNGs keep the layout and stay as the fallback. */
const Crest3D = dynamic(() => import('@/components/NinaroLogo3D').then((m) => m.Crest3D), { ssr: false })
const NinaroLogo3D = dynamic(() => import('@/components/NinaroLogo3D').then((m) => m.NinaroLogo3D), {
  ssr: false,
})
/* Shadows under the 3D pieces, matching the flat crest's. */
const LOGO_SHADOW = `drop-shadow(1px 3px 4px rgba(${INK_RGB}, 0.14))`

/* Cursor depth on the hero. Each layer shifts by its depth in px at the viewport edge:
   positive follows the cursor (near), negative runs against it (far). Uses the standalone
   `translate` property, which composes with each element's existing transform. */
const depth = (px: number) => `calc(var(--nr-dx, 0) * ${px}px) calc(var(--nr-dy, 0) * ${px}px)`
const DEPTH_EASE = 'translate .9s cubic-bezier(.2,.7,.2,1)'
const DEPTH = { logo: 8 }
/* The crest's shadow on the paper: static, at its old resting value. Shared with the intro
   so its crest lands identical to this one. */
const CREST_SHADOW = `drop-shadow(2px 5px 8px rgba(${INK_RGB}, 0.14))`

/* --- Design tokens (organic: ink on paper, see lib/palette.ts) --- */
const PAPER = PALETTE.paper
const INK = PALETTE.ink
const MUTED = PALETTE.inkSoft
const RULE = PALETTE.rule

/* Selected work: on the icon green, faded in from the paper so the hero's wings sink
   behind it. Still: no stars, motes, haze or other motion on this ground (client,
   2026-12-11). Text is the green deepened to an ink. */
const GREEN_TEXT = PIGMENT.greenInk
/* How far the paper takes to turn to green at the top of the section. */
const GREEN_FADE = 'clamp(220px, 38vh, 420px)'
/* Paper into the icon green along a smootherstep curve, sampled finely so no bands show. */
const GREEN_GROUND = `linear-gradient(to bottom, ${Array.from({ length: 13 }, (_, i) => {
  const t = i / 12
  const a = t * t * t * (t * (t * 6 - 15) + 10)
  return `rgba(150, 151, 136, ${a.toFixed(3)}) calc(${GREEN_FADE} * ${t.toFixed(4)})`
}).join(', ')}, ${PIGMENT.iconGreen} 100%)`
/* Card frames: a shade under the green, with a soft drop shadow. */
const GREEN_FRAME: React.CSSProperties = {
  background: 'rgba(35, 36, 27, .1)',
  boxShadow: '0 22px 44px -22px rgba(35, 36, 27, .45)',
}

/* Selected work carousel: the subpages' (components/ArtGallery.tsx) top row, one row of
   large centred cards that steps left and right and loops. Same timing and easing. */
const CAROUSEL = { stepS: 0.8, reducedS: 0.25, ease: 'cubic-bezier(.45,.05,.2,1)', dragStep: 50 }
/* Sideways trackpad swipes: one step each. A swipe needs this much scroll per event to
   start (`min`), or to count as new while the last one's momentum is still running
   (`fresh`). Never two steps within `settleMs`; with no events for `quietMs` the next
   swipe is always new. */
const SWIPE = { min: 12, fresh: 14, settleMs: 350, quietMs: 260 }
/* The subpages' button paper and ink. */
const CAROUSEL_BTN_INK = '#2E3352'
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
}

/* Crest/wordmark width; the wings are sized off it so they keep the design's proportion.
   Grows on large screens so the hero holds the page; height-capped so short laptops keep
   the whole cluster in view. 20% under the earlier clamp(140px, min(19vw, 44vh), 340px)
   (client, 2026-12-11). */
const LOGO_W = 'clamp(112px, min(15.2vw, 35.2vh), 272px)'
/* Unscrolled, the top bar sits at the corners of this frame (in logo widths, centred on the
   logo) rather than the window's, so the icons and TATTOO keep their laptop distance from
   the logo on bigger or full screens. Measured from 1148×801 (client, 2026-12-18). */
const BAR_FRAME = { w: 6.58, h: 4.59 }
const BAR_SIDE = 34
/* The wordmark's ink sits left of its box (the Ò's accent widens it on the right), so it
   is nudged right by this share of its width to sit optically under the crest. */
const WORDMARK_NUDGE = 0.012
/* Wings: the icon green, faint, so they read as a shade of the paper. */
const WING_ALPHA = 0.5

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

/* Load sequence, in seconds from the start: crest, wordmark, the wings start inking in,
   the wordmark's light pass, the top bar once the wings are underway (client, 2026-12-18),
   and the scroll line settles last. The wings' ink-in starts slow: nothing shows for
   ~0.5s, so the bar waits until they are visibly drawing. */
const LOAD = {
  crest: 0.15,
  wordmark: 0.6,
  sheen: 1.45,
  bar: 1.8,
  wings: 0.7,
  wingStagger: 0.1,
  cue: 2.3,
  done: 3.6,
}
/* Wings ink in along their lines, once: seconds per strand, and between strands. */
const WING_DRAW = { duration: 3.2, stagger: 0.16, width: 60 }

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

/* About and Illustrations swapped sides, and both columns drawn in toward the logo
   (client, 2026-12-11). */
const CATS = [
  { label: 'Murals', href: '/walls', left: '31%', top: '21%', rot: 0 },
  { label: 'Paintings', href: '/paintings', left: '27%', top: '36%', rot: 0 },
  { label: 'Installations', href: '/installations', left: '25%', top: '53%', rot: 0 },
  { label: 'About', href: '/bio-contact', left: '26%', top: '68%', rot: 0 },
  { label: 'Stage Design', href: '/stage-design', left: '69%', top: '21%', rot: 0 },
  { label: 'Workshops', href: '/workshops', left: '73%', top: '36%', rot: 0 },
  { label: 'Illustrations', href: '/illustration', left: '75%', top: '53%', rot: 0 },
  { label: 'Shop', href: '/shop', left: '74%', top: '68%', rot: 0 },
] as const

/* The scattered menu never spreads taller than this, centred on the hero (and so on the logo),
   so on tall screens the labels keep their laptop spacing around it (client, 2026-12-18). */
const MENU_MAX_H = 820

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

/** Footer links: small, heavier caps (client, 2026-12-11). */
const MICRO: React.CSSProperties = {
  fontFamily: 'var(--font-sans)',
  fontWeight: 600,
  fontSize: '12px',
  letterSpacing: '.16em',
  textTransform: 'uppercase',
}

/* --- Selected work carousel --- */

type WorkCard = { title: string; cat: string; href: string; image?: string; objectPosition?: string }

/**
 * The subpages' carousel top row (components/ArtGallery.tsx), on the green: one large
 * centred card with its neighbours peeking in, stepped by the Previous / Next buttons,
 * the dots, a drag or swipe, a sideways trackpad scroll or the arrow keys. Cards are
 * rendered three times over so the row loops; the index folds back unseen once a glide
 * settles. A peeking card centres on click; the centred one opens its page.
 * Swipes and drags are taken anywhere in `area` (the whole section), not just the row.
 */
function WorkCarousel({
  works,
  reduced,
  label,
  area,
  skip,
}: {
  works: WorkCard[]
  reduced: boolean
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

  const current = ((index % n) + n) % n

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
        {/* Held still on the page: no rise-in, no scroll lean (client, 2026-12-11). */}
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
                <div className="relative aspect-[4/5] w-full overflow-hidden md:aspect-[16/9]" style={GREEN_FRAME}>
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
                  <h3 className="m-0 text-[11px] font-semibold uppercase tracking-[0.28em]" style={{ color: GREEN_TEXT }}>
                    {w.title}
                  </h3>
                  <span className="text-[10px] uppercase tracking-[0.22em]" style={{ color: GREEN_TEXT }}>
                    {w.cat}
                  </span>
                </div>
              </TransitionLink>
            </div>
          ))}
        </div>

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
            style={{ width: i === current ? 26 : 8, background: GREEN_TEXT, opacity: i === current ? 1 : 0.25 }}
          />
        ))}
      </div>
    </section>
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
  const [narrow, setNarrow] = useState(false)
  // Phones (under 640px): the menu is the subpages' side panel, not the hero menu.
  const [phone, setPhone] = useState(false)
  // Top bar framed round the logo: wide, landscape screens only (see BAR_FRAME).
  const [framed, setFramed] = useState(false)
  const [nudge, setNudge] = useState<readonly number[]>(() => CATS.map(() => 0))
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
  const heroRef = useRef<HTMLElement | null>(null)
  const crestRef = useRef<HTMLDivElement | null>(null)
  const [reducedMotion, setReducedMotion] = useState(false)
  const menuBtnRef = useRef<HTMLButtonElement | null>(null)
  const layerRef = useRef<HTMLDivElement | null>(null)
  // Arriving via the page wipe mounts this page hidden, so the load sequence waits for
  // the panel to clear. Captured once at mount so it never re-triggers.
  const covered = useTransitionCovered()
  const [loadDelay] = useState(() => (covered ? HOME_CLEAR_DELAY : 0))
  const at = (t: number) => `${(loadDelay + t).toFixed(2)}s`
  // The 3D crest and wordmark take over from the flat art once the load sequence (or the
  // intro) has played out, so the first load is unchanged.
  const [loaded, setLoaded] = useState(false)
  const [crest3dReady, setCrest3dReady] = useState(false)
  const [logo3dReady, setLogo3dReady] = useState(false)
  const [crest3dLost, setCrest3dLost] = useState(false)
  const [logo3dLost, setLogo3dLost] = useState(false)
  const onCrest3dReady = useCallback(() => setCrest3dReady(true), [])
  const onLogo3dReady = useCallback(() => setLogo3dReady(true), [])
  // Home intro: a full page load only. Until it opens, the hero's entrance is held.
  const playIntro = useIntroOnce()
  const [heroGo, setHeroGo] = useState(!playIntro)
  const openHero = useCallback(() => setHeroGo(true), [])
  const scrolled = useScrolled()
  // The hero's own logo covers the crest's job until most of the hero has scrolled away.
  // Over the green: once the ground under the bar is half green (halfway through the section's
  // fade-in, GREEN_FADE), the bar's crest and icons turn paper and TATTOO turns green ink,
  // together with the band (client, 2026-12-18).
  const overNight = useScrolled(
    () => (workRef.current?.offsetTop ?? Infinity) + Math.min(420, Math.max(220, window.innerHeight * 0.38)) * 0.5 - 30,
  )
  const pastHero = useScrolled(() => window.innerHeight * 0.75)
  const barRef = useRef<HTMLDivElement | null>(null)

  // The bar's band takes the colour of the ground under it: --nr-band-tone follows the green
  // section's fade-in (GREEN_FADE, same smootherstep as GREEN_GROUND) at the band's middle.
  useEffect(() => {
    let frame = 0
    const sync = () => {
      frame = 0
      const bar = barRef.current
      const work = workRef.current
      if (!bar || !work) return
      const fade = Math.min(420, Math.max(220, window.innerHeight * 0.38))
      const bandH = (bar.firstElementChild as HTMLElement | null)?.offsetHeight ?? 0
      const t = Math.min(1, Math.max(0, (bandH / 2 - work.getBoundingClientRect().top) / fade))
      const a = t * t * t * (t * (t * 6 - 15) + 10)
      bar.style.setProperty('--nr-band-tone', a.toFixed(3))
    }
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(sync)
    }
    sync()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [])

  // Below ~900px the scattered menu stacks into a centred column (same stagger).
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 899px)')
    const mqPhone = window.matchMedia('(max-width: 639px)')
    const mqFramed = window.matchMedia('(min-width: 900px) and (orientation: landscape)')
    const sync = () => {
      setNarrow(mq.matches)
      setPhone(mqPhone.matches)
      setFramed(mqFramed.matches)
    }
    sync()
    mq.addEventListener('change', sync)
    mqPhone.addEventListener('change', sync)
    mqFramed.addEventListener('change', sync)
    return () => {
      mq.removeEventListener('change', sync)
      mqPhone.removeEventListener('change', sync)
      mqFramed.removeEventListener('change', sync)
    }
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
    // The phone panel slides over wherever the page is, so it opens at once.
    if (menuOpen || phone || window.scrollY < 4) {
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
  const centreHidden = narrow && !phone && menuOpen
  // Phones: the side panel is open.
  const panelOpen = phone && menuOpen

  // The page behind the phone panel holds still, as on the subpages.
  useEffect(() => {
    if (!panelOpen) return
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = ''
    }
  }, [panelOpen])

  // Scroll: the hero's parallax and the wings sinking under Selected work, written once
  // per frame. Reduced motion: no movement.
  useEffect(() => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    let frame = 0
    const apply = () => {
      frame = 0
      if (still) return
      const top = workRef.current?.getBoundingClientRect().top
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

    const measure = () => {
      const logo = logoRef.current
      const layer = layerRef.current
      if (narrow || !logo || !layer) {
        setNudge((prev) => (prev.some((d) => d !== 0) ? CATS.map(() => 0) : prev))
        return
      }

      const box = logo.getBoundingClientRect()
      const origin = layer.getBoundingClientRect()
      const next = CATS.map(() => 0)

      layer.querySelectorAll<HTMLElement>('[data-nr-item]').forEach((el) => {
        // Offset geometry is the resting position: it ignores the transform, so a nudge
        // already applied — or one mid-transition — never feeds back into the next pass.
        const left = origin.left + el.offsetLeft - el.offsetWidth / 2
        const right = left + el.offsetWidth
        const top = origin.top + el.offsetTop - el.offsetHeight / 2
        const bottom = top + el.offsetHeight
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

      {/* Phones: the subpages' side panel is the menu (client, 2026-12-11). data-nr-item:
          taps inside it count as the menu, so they don't close it before a link fires. */}
      {phone && (
        <SidePanel data-nr-item="" open={menuOpen} pathname="/" onClose={() => setMenuOpen(false)} />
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
          ref={barRef}
          // items-start: the menu icon column grows tall on desktop, so top-aligning
          // keeps TATTOO near the top rather than centred on the column.
          // Above the phone panel while it is open, so the icons close it (as on the subpages).
          className={`pointer-events-none fixed left-0 right-0 top-0 flex items-start justify-between ${panelOpen ? 'z-[70]' : 'z-30'}`}
          style={{
            // Framed only on wide landscape screens; phones and portrait tablets keep the corners.
            paddingTop: scrolled || !framed
              ? navBarPad(true)
              : `max(${navBarPad(false)}px, calc((100vh - ${LOGO_W} * ${BAR_FRAME.h}) / 2 + ${navBarPad(false)}px))`,
            paddingLeft: scrolled || !framed ? BAR_SIDE : `max(${BAR_SIDE}px, calc((100% - ${LOGO_W} * ${BAR_FRAME.w}) / 2 + ${BAR_SIDE}px))`,
            paddingRight: scrolled || !framed ? BAR_SIDE : `max(${BAR_SIDE}px, calc((100% - ${LOGO_W} * ${BAR_FRAME.w}) / 2 + ${BAR_SIDE}px))`,
            transition: `padding ${NAV_TRANSITION}`,
          }}
        >
          <NavBand show={scrolled} tone />
          <NavCrest compact show={pastHero && !menuOpen} cutout={overNight} />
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
                  opacity: overNight ? 0 : 1,
                  transition: `width ${NAV_TRANSITION}, transform .5s ${EASE}, opacity .5s ease`,
                }}
              />
              {/* Over the green: the same icons as a paper-coloured cut-out (as the crest). */}
              <span
                className="pointer-events-none absolute left-0 top-0 block"
                style={{ filter: 'url(#nr-paper-cut)', opacity: overNight ? 1 : 0, transition: 'opacity .5s ease' }}
              >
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
              <svg aria-hidden="true" width="0" height="0" className="absolute">
                <filter id="nr-paper-cut" colorInterpolationFilters="sRGB">
                  <feFlood floodColor={PAPER} />
                  <feComposite in2="SourceAlpha" operator="in" />
                </filter>
              </svg>
            </span>
          </button>

          <a
            href="https://lineacruda.com"
            target="_blank"
            rel="noopener"
            // The phone panel has its own TATTOO, so this one steps aside while it is open.
            className={`relative flex items-center p-1.5 ${panelOpen ? 'pointer-events-none' : 'pointer-events-auto'}`}
            tabIndex={panelOpen ? -1 : undefined}
            style={{ animation: `nr-bar-in .9s ${EASE} ${at(LOAD.bar + 0.08)} both` }}
          >
            {/* Small caps, no flower (client, 2026-12-11). */}
            <span
              style={{
                fontFamily: 'var(--font-display)',
                fontWeight: 600,
                fontSize: '13px',
                letterSpacing: '.16em',
                textTransform: 'uppercase',
                color: overNight ? GREEN_TEXT : MUTED,
                opacity: panelOpen ? 0 : 1,
                transition: `color ${NAV_TRANSITION}, opacity .4s ease`,
              }}
            >
              Tattoo
            </span>
          </a>
        </div>

        {/* Centre cluster */}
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
            {/* Wings — outside the tilt plane and the cursor depth so they hold still, and
                positioned out of flow so logoRef's box (read by the collision measure) is
                unchanged. Only the scroll parallax below moves them. */}
            {/* Wings parallax — trails the page, so the logo lifts away from them on scroll */}
            <div ref={wingsParRef} style={{ willChange: 'transform' }}>
            <div
              aria-hidden="true"
              style={{
                opacity: menuOpen ? 0.2 : WING_ALPHA,
                transition: 'opacity .5s ease',
              }}
            >
              {/* Wings: in the icon green, inked in once along their lines. */}
              <div style={{ ...WING, right: WING_GAP, color: PIGMENT.iconGreen }}>
                <InkArt src={SVG.wingLeft.src} ratio={SVG.wingLeft.ratio} draw={{ ...WING_DRAW, delay: at(LOAD.wings) }} />
              </div>
              <div style={{ ...WING, left: WING_GAP, color: PIGMENT.iconGreen }}>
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
                }}
              >
                <Image
                  src={ART.ornament}
                  alt=""
                  width={1192}
                  height={1328}
                  priority
                  className="block h-auto w-full"
                  style={{
                    opacity: crest3dReady && !crest3dLost ? 0 : 1,
                    transition: 'opacity .6s ease',
                    filter: CREST_SHADOW,
                  }}
                />
                {/* 3D crest over the flat one; the PNG keeps the layout box and stays as the
                    fallback. Each carries its own shadow, as the wordmark does: a shadow on
                    the box holding both was drawn as a square on iPhone Safari while the 3D
                    canvas loaded (client, 2026-12-11). */}
                {loaded && !reducedMotion && (
                  <Crest3D
                    visible={crest3dReady}
                    shadow={CREST_SHADOW}
                    onReady={onCrest3dReady}
                    onLost={setCrest3dLost}
                  />
                )}
              </div>
              </div>
              <div
                ref={wordmarkRef}
                className="relative inline-block"
                // After the intro it is already in place, so it has no entrance of its own.
                // `left` (not a transform) so the intro's measure lands on the nudged spot.
                style={{
                  left: `calc(${LOGO_W} * ${WORDMARK_NUDGE})`,
                  animation: playIntro ? 'none' : `nr-rise-in 1s ${EASE} ${at(LOAD.wordmark)} both`,
                }}
              >
                <Image
                  src={ART.ninaro}
                  alt="NINARÒ"
                  width={1252}
                  height={463}
                  priority
                  className="block h-auto"
                  style={{ width: LOGO_W, opacity: logo3dReady && !logo3dLost ? 0 : 1, transition: 'opacity .6s ease' }}
                />
                {loaded && !reducedMotion && (
                  <NinaroLogo3D visible={logo3dReady} shadow={LOGO_SHADOW} onReady={onLogo3dReady} onLost={setLogo3dLost} />
                )}
              </div>
            </div>
            </div>
          </div>

        </div>

        {/* Scattered menu layer */}
        <div
          ref={layerRef}
          className={narrow ? 'absolute inset-0' : 'absolute inset-x-0'}
          style={{
            ...(narrow
              ? {}
              : {
                  top: `max(0px, calc((100% - ${MENU_MAX_H}px) / 2))`,
                  bottom: `max(0px, calc((100% - ${MENU_MAX_H}px) / 2))`,
                }),
            zIndex: menuOpen ? 25 : 5,
            pointerEvents: menuOpen ? 'auto' : 'none',
          }}
        >
          {!phone && CATS.map((c, i) => {
            const external = c.href.startsWith('http')
            const style: React.CSSProperties = {
              position: 'absolute',
              left: narrow ? '50%' : c.left,
              // Stacked: a 6% step tightens the column, and the 26% start keeps the
              // 9-item span (48%) centred in the hero.
              top: narrow ? `${26 + i * 6}%` : c.top,
              fontFamily: 'var(--font-display)',
              // Small caps in a shade of the icon green (client, 2026-12-11); the hover
              // widening is the original gesture rescaled to this baseline.
              fontSize: 'clamp(13px, 1.15vw, 17px)',
              textTransform: 'uppercase',
              letterSpacing: hover === i ? '.2em' : '.16em',
              fontWeight: 600,
              whiteSpace: 'nowrap',
              color: hover === i ? GREEN_TEXT : hover === null ? PIGMENT.greenLabel : PIGMENT.iconGreen,
              transform:
                `translate(-50%,-50%) translateX(${nudge[i] ?? 0}px) ` +
                `rotate(${narrow ? 0 : c.rot}deg) translateY(${menuOpen ? '0px' : '8px'})`,
              opacity: menuOpen ? 1 : 0,
              transition:
                `opacity .7s ${EASE} ${i * MENU_STAGGER}ms, ` +
                `transform .9s ${EASE} ${i * MENU_STAGGER}ms, ` +
                `color .4s ease, letter-spacing .4s ease`,
            }
            const shared = {
              style,
              'data-nr-item': i,
              tabIndex: menuOpen ? 0 : -1,
              'aria-hidden': !menuOpen,
              onMouseEnter: () => setHover(i),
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

      {/* ===== Selected work ===== On the icon green, faded in from the paper, so the
          hero's wings sink behind it. Held still: no stars, motes, glow, art or entrance
          motion; only the carousel steps when asked (client, 2026-12-11). Over the hero (z-21). */}
      <section
        ref={workRef}
        // The whole section takes the carousel's sideways swipes; vertical scroll stays native.
        className="relative z-[21] select-none [touch-action:pan-y]"
        style={{ paddingTop: `calc(${GREEN_FADE} + clamp(40px, 5vw, 80px))`, color: GREEN_TEXT }}
      >
        {/* Green ground, fading in from the paper over GREEN_FADE. */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ background: GREEN_GROUND }} />

        <div
          className="relative mx-auto flex max-w-[1500px] items-baseline gap-[18px]"
          style={{ padding: '0 clamp(22px, 5vw, 84px)', marginBottom: 'clamp(30px, 4vw, 56px)' }}
        >
          <h2
            className="m-0"
            style={{
              fontFamily: 'var(--font-sans)',
              fontSize: 'clamp(22px, 2.2vw, 30px)',
              fontWeight: 600,
              letterSpacing: '.06em',
              textTransform: 'uppercase',
              color: GREEN_TEXT,
            }}
          >
            {selectedWork?.heading ?? 'Selected work'}
          </h2>
          <span className="flex-1" />
          <span style={{ fontSize: '10.5px', fontWeight: 600, letterSpacing: '.24em', textTransform: 'uppercase', color: GREEN_TEXT }}>
            {selectedWork?.years ?? '2021 — 2026'}
          </span>
        </div>

        <WorkCarousel
          works={works}
          reduced={reducedMotion}
          label={selectedWork?.heading ?? 'Selected work'}
          area={workRef}
        />

        {/* Footer: no rule, small heavier caps (client, 2026-12-11). */}
        <div
          className="relative mx-auto flex max-w-[1500px] flex-wrap items-center justify-between gap-6 pt-[26px]"
          style={{
            margin: 'clamp(60px, 8vw, 120px) clamp(22px, 5vw, 84px) 0',
            paddingBottom: '60px',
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
            <TransitionLink href="/bio-contact" className="hover:opacity-70" style={MICRO}>
              About
            </TransitionLink>
            <TransitionLink href="/shop" className="hover:opacity-70" style={MICRO}>
              Shop
            </TransitionLink>
            <a href="https://lineacruda.com" target="_blank" rel="noopener" className="hover:opacity-70" style={MICRO}>
              Tattoos ↗
            </a>
          </div>
        </div>
      </section>
    </div>
  )
}

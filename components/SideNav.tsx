'use client'

import React, { useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import { usePathname } from 'next/navigation'
import { TransitionLink } from '@/components/PageTransition'
import { FlowerStrip } from '@/components/FlowerIcon'
import { PALETTE, PIGMENT } from '@/lib/palette'
import { CANVAS_MAP } from '@/lib/canvasMap'

/* --- Tokens shared with the home page (NinaroHome) --- */
export const PAPER = PALETTE.paper
const INK = PALETTE.inkSoft
const ACCENT = PALETTE.ink
const PANEL = PIGMENT.sageMist
const EASE = 'cubic-bezier(.2,.7,.2,1)'

const NINARO = '/images/assets/ninaro.png'
const CREST = '/images/assets/opera-senza.png'

/* Icon column at rest, shared with the home page; compact once the page scrolls. A quarter
   smaller than the earlier factor of 0.133 (client, 2026-12-11). */
const ICON_W = 'calc(clamp(174px, 24.5vw, 340px) * 0.1)'
const ICON_W_COMPACT = 'calc(clamp(174px, 24.5vw, 340px) * 0.1 * 0.5)'
/* Column height at rest (art is 77×247), plus the bar's 30px top pad and the button's 6px pads. */
const BAR_H = 'calc(clamp(174px, 24.5vw, 340px) * 0.1 * 247 / 77 + 42px)'
/* Compact bar: 14px top pad, 6px button pads, half-height column, 14px below. */
const BAND_H = 'calc(clamp(174px, 24.5vw, 340px) * 0.1 * 0.5 * 247 / 77 + 40px)'
/* Resting icon column height, and the subpage crest: ~93% of that height (about 121×135 on desktop). */
const ICON_H = 'calc(clamp(174px, 24.5vw, 340px) * 0.1 * 247 / 77)'
const CREST_W = 'calc(clamp(174px, 24.5vw, 340px) * 0.356)'

const ICON_GROW = 0.12
const ICON_REACH = 180

/* The menu is a small map of the page canvas (client, 2026-12-11): each page a mounted
   tile where it sits on the board (lib/canvasMap.ts), Home's crest in the middle. Read
   from the map, so the menu and the camera move can't drift apart. Columns: x -1, 0, 1;
   rows: y -1.5 … 1.5, top to bottom. Home (y 0) spans the two middle rows.
   Listed in reading order down the board (left side, Home, right side), which is also the
   order of the single column the board folds into on very narrow phones (under 360px). */
const BOARD = Object.entries(CANVAS_MAP)
  .map(([href, page]) => ({
    href,
    label: page.label,
    col: page.x + 2,
    row: href === '/' ? '2 / span 2' : `${page.y + 2.5}`,
    order: page.x * 10 + page.y,
  }))
  .sort((a, b) => a.order - b.order)
/* Tile look: the same mount as the frames in the camera move (PageTransition MOUNT). */
const TILE = {
  mount: PIGMENT.paperLight,
  page: PAPER,
  cut: 'rgba(77, 69, 96, .18)',
  shadow: '0 6px 14px -8px rgba(46, 38, 60, .35)',
  shadowLift: '0 12px 22px -10px rgba(46, 38, 60, .4)',
  here: 'rgba(150, 151, 136, .42)', // PIGMENT.iconGreen, softened: the page you're on
}

/**
 * True once the page has scrolled past `px`. Pass a function for a threshold that
 * depends on the viewport; it is read on every check, so it may change between renders.
 */
export function useScrolled(px: number | (() => number) = 40) {
  const [scrolled, setScrolled] = useState(false)
  const threshold = useRef(px)
  useEffect(() => {
    threshold.current = px
  })
  useEffect(() => {
    const sync = () => {
      const t = threshold.current
      setScrolled(window.scrollY > (typeof t === 'function' ? t() : t))
    }
    sync()
    window.addEventListener('scroll', sync, { passive: true })
    window.addEventListener('resize', sync)
    return () => {
      window.removeEventListener('scroll', sync)
      window.removeEventListener('resize', sync)
    }
  }, [])
  return scrolled
}

/** Bar top padding and icon width for the rest / compact states, with the shared easing. */
export const navBarPad = (compact: boolean) => (compact ? 14 : 30)
export const navIconWidth = (compact: boolean) => (compact ? ICON_W_COMPACT : ICON_W)
export const NAV_TRANSITION = `.5s ${EASE}`

/**
 * Paper band behind the fixed bar. Slightly see-through with a soft blur, and masked
 * to fade out at its lower edge so scrolled content slips under it without a hard line.
 * Sits inside the fixed bar; the bar's own children must be `relative` to paint above it.
 */
export function NavBand({ show, dark = false, tone = false }: { show: boolean; dark?: boolean; tone?: boolean }) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-0"
      style={{
        height: BAND_H,
        // dark: the icon green, for when the home page's green section sits under the bar
        // tone: the parent writes --nr-band-tone (0 paper … 1 green) as the ground under the bar
        // turns, so the band always matches what is behind it (home page, client 2026-12-18).
        background: tone
          ? 'color-mix(in srgb, rgba(150, 151, 136, .86) calc(var(--nr-band-tone, 0) * 100%), rgba(239, 235, 226, .86))'
          : dark
            ? 'rgba(150, 151, 136, .86)'
            : 'rgba(239, 235, 226, .86)',
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
        maskImage: 'linear-gradient(to bottom, #000 72%, transparent)',
        WebkitMaskImage: 'linear-gradient(to bottom, #000 72%, transparent)',
        opacity: show ? 1 : 0,
        transition: tone ? `opacity ${NAV_TRANSITION}` : `opacity ${NAV_TRANSITION}, background-color ${NAV_TRANSITION}`,
      }}
    />
  )
}

/* Crest top offset: bar pad + button pad, plus half the difference between the icon
   column and the crest heights, so the two stay centred on each other in both states. */
const CREST_H = `${CREST_W} * 1328 / 1192`
const CREST_TOP = `calc(36px + (${ICON_H} - ${CREST_H}) / 2)`
const CREST_TOP_COMPACT = `calc(20px + (${ICON_H} - ${CREST_H}) / 4)`

/**
 * Opera Senza crest, centred in the fixed bar and linking home. Shrinks to half with the
 * icons when `compact`. Must sit inside the fixed bar, which is its positioning box.
 */
/** `cutout`: the crest as a paper-coloured silhouette (as in the Home wipe), for the green ground. */
export function NavCrest({ compact, show, cutout = false }: { compact: boolean; show: boolean; cutout?: boolean }) {
  return (
    // Outer box carries placement and visibility; the link inside carries the entrance.
    // Kept apart because nr-fadeup fills `both`, and would pin opacity and transform.
    <div
      data-transition-crest
      className="absolute left-1/2"
      style={{
        top: compact ? CREST_TOP_COMPACT : CREST_TOP,
        transform: 'translateX(-50%)',
        opacity: show ? 1 : 0,
        pointerEvents: show ? 'auto' : 'none',
        transition: `top ${NAV_TRANSITION}, opacity .5s ease`,
      }}
    >
      <TransitionLink
        href="/"
        aria-label="NINARÒ — home"
        tabIndex={show ? 0 : -1}
        className="block"
        style={{ animation: `nr-fadeup 1.5s ${EASE} .1s both` }}
      >
        <span className="relative block">
          <Image
            src={CREST}
            alt=""
            width={1192}
            height={1328}
            priority
            className="block h-auto"
            style={{
              width: compact ? `calc(${CREST_W} * 0.5)` : CREST_W,
              opacity: cutout ? 0 : 1,
              transition: `width ${NAV_TRANSITION}, opacity .5s ease`,
            }}
          />
          <span
            aria-hidden="true"
            className="absolute inset-0"
            style={{
              backgroundColor: PIGMENT.paper,
              WebkitMaskImage: `url(${CREST})`,
              maskImage: `url(${CREST})`,
              WebkitMaskSize: 'contain',
              maskSize: 'contain',
              WebkitMaskRepeat: 'no-repeat',
              maskRepeat: 'no-repeat',
              WebkitMaskPosition: 'center',
              maskPosition: 'center',
              opacity: cutout ? 1 : 0,
              transition: 'opacity .5s ease',
            }}
          />
        </span>
      </TransitionLink>
    </div>
  )
}

/** Subpage navigation: fixed icon bar (as on the home page) opening a left-hand panel. */
/**
 * The menu as a small map of the page canvas: mounted tiles where the pages sit on the
 * board, Home's crest in the middle, the page you're on marked in green. Folds into one
 * column under 360px. Used by the subpage menu and, on narrow screens, the home menu.
 * `itemStyle(i)` gives each tile its entrance (tiles run in reading order down the board).
 */
export function MenuBoard({
  open,
  pathname,
  onNavigate,
  itemStyle,
  className = '',
}: {
  open: boolean
  pathname: string
  onNavigate: () => void
  itemStyle: (i: number) => React.CSSProperties
  className?: string
}) {
  return (
    <ul
      className={`m-0 grid list-none grid-cols-[1fr_clamp(56px,16%,72px)_1fr] grid-rows-[repeat(4,auto)] gap-2.5 p-0 max-[359px]:grid-cols-1 max-[359px]:grid-rows-none max-[359px]:gap-2 ${className}`}
    >
      {BOARD.map((t, i) => {
        const active = pathname === t.href
        const home = t.href === '/'
        return (
          <li
            key={t.href}
            className="min-w-0 [grid-column:var(--col)] [grid-row:var(--row)] max-[359px]:[grid-column:auto] max-[359px]:[grid-row:auto]"
            style={{ '--col': t.col, '--row': t.row, ...itemStyle(i) } as React.CSSProperties}
          >
            <TransitionLink
              href={t.href}
              tabIndex={open ? 0 : -1}
              aria-current={active ? 'page' : undefined}
              aria-label={home ? 'NINARÒ — home' : undefined}
              onClick={(e) => {
                // The page you're on: just close the menu, no move to the same page.
                if (active) e.preventDefault()
                onNavigate()
              }}
              className="group block h-full rounded-[5px] p-[5px] transition-[box-shadow,translate] duration-300 hover:-translate-y-0.5 hover:shadow-[var(--lift)] motion-reduce:transition-none motion-reduce:hover:translate-y-0"
              style={
                {
                  background: TILE.mount,
                  boxShadow: TILE.shadow,
                  '--lift': TILE.shadowLift,
                } as React.CSSProperties
              }
            >
              <span
                className={`flex h-full items-center justify-center rounded-[2px] px-1.5 text-center max-[359px]:py-3 ${home ? 'max-[359px]:py-2' : 'aspect-[3/2] max-[359px]:aspect-auto'}`}
                style={{
                  background: active ? TILE.here : TILE.page,
                  boxShadow: `inset 0 0 0 1px ${TILE.cut}`,
                  transition: 'background-color .4s ease',
                }}
              >
                {home ? (
                  <Image src={CREST} alt="" width={1192} height={1328} className="block h-auto w-[62%] max-[359px]:w-7" />
                ) : (
                  <span
                    className="block text-[10px] leading-tight tracking-[.14em] transition-[letter-spacing] duration-300 group-hover:tracking-[.2em] sm:text-[11px]"
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontWeight: 600,
                      textTransform: 'uppercase',
                      color: active ? PIGMENT.greenInk : PIGMENT.greenLabel,
                    }}
                  >
                    {t.label}
                  </span>
                )}
              </span>
            </TransitionLink>
          </li>
        )
      })}
    </ul>
  )
}

/**
 * The slide-in menu panel and its dim layer: NINARÒ and the board of pages. Opened by
 * the menu icons, which sit above it in the page's fixed bar and close it again. Used by
 * the subpages and, on phones, by the home page (client, 2026-12-11). Escape and the
 * scroll lock belong to the page that owns `open`.
 */
export function SidePanel({
  open,
  pathname,
  onClose,
  ...rest
}: {
  open: boolean
  pathname: string
  onClose: () => void
} & React.HTMLAttributes<HTMLElement>) {
  // Staggered entrance as the panel opens: item i arrives 50ms after item i - 1.
  const reveal = (i: number): React.CSSProperties => ({
    opacity: open ? 1 : 0,
    transform: open ? 'none' : 'translateX(-14px)',
    transition:
      `opacity .6s ${EASE} ${open ? 150 + i * 50 : 0}ms, ` +
      `transform .7s ${EASE} ${open ? 150 + i * 50 : 0}ms`,
  })

  const linkStyle = (active: boolean, i: number): React.CSSProperties => {
    const r = reveal(i)
    return {
      // Small caps, as on the home menu (client, 2026-12-11).
      fontFamily: 'var(--font-display)',
      fontWeight: 600,
      fontSize: '15px',
      letterSpacing: '.14em',
      textTransform: 'uppercase',
      lineHeight: 1.4,
      color: active ? ACCENT : INK,
      ...r,
      transition: `${r.transition}, color .4s ease, letter-spacing .4s ease`,
    }
  }

  return (
    <>
    {/* Dim layer — clicking anywhere outside the panel closes it */}
    <div
      aria-hidden="true"
      onClick={() => onClose()}
      className="fixed inset-0 z-[64] motion-reduce:transition-none"
      style={{
        background: 'rgba(77, 69, 96, .18)',
        opacity: open ? 1 : 0,
        pointerEvents: open ? 'auto' : 'none',
        transition: 'opacity .5s ease',
      }}
    />

    {/* Panel */}
    <nav
      {...rest}
      id="side-nav"
      aria-label="Site"
      aria-hidden={!open}
      className="fixed left-0 top-0 z-[65] flex h-dvh flex-col overflow-y-auto px-6 pb-10 max-[399px]:px-4 sm:px-[40px] motion-reduce:transition-none"
      style={{
        // Wide enough for the board's two columns; the full width on phones.
        width: 'min(460px, 100vw)',
        background: PANEL,
        // Where the browser shows a scrollbar (Windows, older Macs, "always show"), keep it a
        // thin sage one on a clear track instead of the default grey strip.
        scrollbarWidth: 'thin',
        scrollbarColor: `${PIGMENT.iconGreen} transparent`,
        // 48px of air between the icons and the NINARÒ wordmark.
        paddingTop: `calc(${BAR_H} + 48px)`,
        transform: open ? 'none' : 'translateX(-100%)',
        boxShadow: open ? '0 0 40px rgba(77, 69, 96, .12)' : 'none',
        transition: `transform .5s ${EASE}, box-shadow .5s ease`,
      }}
    >
      <TransitionLink
        href="/"
        tabIndex={open ? 0 : -1}
        onClick={() => onClose()}
        className="mb-8 block"
        style={linkStyle(false, 0)}
      >
        <Image src={NINARO} alt="NINARÒ" width={1252} height={463} className="block h-auto w-[180px]" />
      </TransitionLink>

      <MenuBoard open={open} pathname={pathname} onNavigate={() => onClose()} itemStyle={(i) => reveal(i + 1)} />
    </nav>
    </>
  )
}

export function SideNav() {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const scrolled = useScrolled()
  // 0..1 — how close the cursor is to the icons; 1 is touching.
  const [near, setNear] = useState(0)
  const iconsRef = useRef<HTMLSpanElement | null>(null)

  // Icon proximity, gated like the home page: no hover devices, no reduced motion.
  useEffect(() => {
    if (!window.matchMedia('(hover: hover)').matches) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    let frame = 0
    const onMove = (e: PointerEvent) => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const box = iconsRef.current?.getBoundingClientRect()
        if (!box) return
        const dx = Math.max(box.left - e.clientX, 0, e.clientX - box.right)
        const dy = Math.max(box.top - e.clientY, 0, e.clientY - box.bottom)
        const t = Math.max(0, 1 - Math.hypot(dx, dy) / ICON_REACH)
        setNear((prev) => (Math.abs(prev - t) < 0.01 ? prev : t))
      })
    }

    window.addEventListener('pointermove', onMove, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', onMove)
    }
  }, [])

  // Escape closes; the page behind holds still while the panel is open.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [open])

  return (
    <>
      {/* In-flow spacer: the bar is fixed, so this holds its resting height. Paper so it
          matches the page beneath, whichever wrapper the page renders below it. */}
      <div aria-hidden="true" style={{ height: BAR_H, background: PAPER }} />

      {/* Fixed bar — above the panel so the icons double as the close control */}
      <div
        className="pointer-events-none fixed inset-x-0 top-0 z-[70] px-[34px]"
        style={{ paddingTop: navBarPad(scrolled), transition: `padding-top ${NAV_TRANSITION}` }}
      >
        <NavBand show={scrolled && !open} />
        {/* Hidden while the panel is open: on phones the panel runs under it. */}
        <NavCrest compact={scrolled} show={!open} />
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-label={open ? 'Close menu' : 'Menu'}
          aria-expanded={open}
          aria-controls="side-nav"
          className="pointer-events-auto relative block cursor-pointer border-0 bg-transparent p-1.5"
          style={{ animation: 'nr-fadeup 1s ease .2s both' }}
        >
          <span ref={iconsRef} className="relative block" aria-hidden="true">
            <FlowerStrip
              variant="purple"
              state={open ? 'open' : 'closed'}
              style={{
                width: navIconWidth(scrolled),
                transform: `scale(${(1 + near * ICON_GROW).toFixed(3)})`,
                transition: `width ${NAV_TRANSITION}, transform ${NAV_TRANSITION}`,
              }}
            />
          </span>
        </button>
      </div>

      <SidePanel open={open} pathname={pathname} onClose={() => setOpen(false)} />
    </>
  )
}

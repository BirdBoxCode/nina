'use client'

import React, { useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import { PIGMENT } from '@/lib/palette'
import { InkArt } from '@/components/InkArt'

/*
 * Home intro. Covers the hero on a full page load (first visit or refresh, never on an
 * in-app navigation), then hands off to it.
 *
 * Paper ground. The crest inks in along its lines, then the full-colour crest fades in over
 * the line as the line fades out, then the wordmark fades in. Each sits exactly where the
 * hero's own rests, so when the paper fades away the hero is already there underneath.
 *
 * Every moving part animates opacity only (the ink-in is a mask stroke's dash offset).
 */

/* Shared with NinaroHome's tokens; kept here to avoid a circular import. */
const PAPER = '#EFEBE2'

/* Timeline, in seconds from mount. Total (OPEN + EXIT) stays under 2.2s. */
const T = {
  /* The crest's line inks in: 21 strands, each DRAW.duration, DRAW.stagger apart. */
  line: 0.1,
  /* Full-colour crest fades in over the line while the line fades out. */
  fill: 1.0,
  fillDur: 0.6,
  /* Wordmark fades in. */
  wordmark: 1.15,
  wordmarkDur: 0.5,
  /* Hand-off: the hero is told to start, and the paper fades away over EXIT. */
  open: 1.7,
  exit: 0.4,
}
const DRAW = { duration: 1.2, stagger: 0.01, width: 40 }
/* The crest line drawn as an outline, matching the wings: as thin as their lines (10 units
   renders ~1.9px at the largest logo, the wings ~1.95px), in their icon green at their
   opacity (client, 2026-12-18). */
const CREST_OUTLINE = 10
const CREST_LINE = { color: PIGMENT.iconGreen, opacity: 0.5 }

/* Module scope survives in-app navigation and resets on a full load or refresh. */
let introShown = false

/** True when this mount should play the intro (a full page load, not an in-app visit). */
export function useIntroOnce() {
  const [play] = useState(() => !introShown)
  useEffect(() => {
    introShown = true
  }, [])
  return play
}

/** Where the hero's crest and wordmark rest, in viewport px. */
export type IntroLayout = {
  crest: { left: number; top: number; w: number }
  wordmark: { left: number; top: number; w: number }
}

export function HomeIntro({
  measure,
  crestSrc,
  crestLineSrc,
  crestLineRatio,
  crestShadow,
  wordmarkSrc,
  onOpen,
}: {
  /** Where the hero's crest and wordmark rest, in viewport px; null until laid out. */
  measure: () => IntroLayout | null
  /** Full-colour crest (the hero's own image). */
  crestSrc: string
  /** The crest's traced line art, inked in first; sits 1:1 over crestSrc. */
  crestLineSrc: string
  crestLineRatio: number
  /** The hero crest's static drop-shadow, so the two match at the hand-off. */
  crestShadow: string
  wordmarkSrc: string
  /** Called at the hand-off: the hero's entrance starts here. */
  onOpen: () => void
}) {
  const [layout, setLayout] = useState<IntroLayout | null>(null)
  const [phase, setPhase] = useState<'loading' | 'opening' | 'gone'>('loading')
  const onOpenRef = useRef(onOpen)
  const measureRef = useRef(measure)
  // Read by the per-frame measure below, which stops once the intro is gone: it measures
  // the hero every frame (forcing layout), and left running it would stall scrolling.
  const goneRef = useRef(false)

  useEffect(() => {
    onOpenRef.current = onOpen
    measureRef.current = measure
    goneRef.current = phase === 'gone'
  })

  // Place the crest and wordmark over their hero counterparts, checked every frame: the
  // hero shifts when the scroll lock removes the scrollbar, when fonts land and on resize.
  // State only updates when something moved by more than half a pixel.
  useEffect(() => {
    let frame = 0
    let last: IntroLayout | null = null
    const near = (x: number, y: number) => Math.abs(x - y) <= 0.5
    const same = (a: IntroLayout['crest'], b: IntroLayout['crest']) =>
      near(a.left, b.left) && near(a.top, b.top) && near(a.w, b.w)
    const check = () => {
      if (goneRef.current) return
      const next = measureRef.current()
      if (next && !(last && same(next.crest, last.crest) && same(next.wordmark, last.wordmark))) {
        last = next
        setLayout(next)
      }
      frame = requestAnimationFrame(check)
    }
    frame = requestAnimationFrame(check)
    return () => cancelAnimationFrame(frame)
  }, [])

  // No scrolling under the intro.
  useEffect(() => {
    if (phase !== 'loading') return
    const root = document.documentElement
    const prev = root.style.overflow
    root.style.overflow = 'hidden'
    return () => {
      root.style.overflow = prev
    }
  }, [phase])

  useEffect(() => {
    if (phase === 'loading') {
      const id = setTimeout(() => {
        setPhase('opening')
        onOpenRef.current()
      }, T.open * 1000)
      return () => clearTimeout(id)
    }
    if (phase === 'opening') {
      const id = setTimeout(() => setPhase('gone'), T.exit * 1000)
      return () => clearTimeout(id)
    }
  }, [phase])

  if (phase === 'gone') return null

  const opening = phase === 'opening'
  const fadeIn = (at: number, dur: number) => `nr-intro-fill ${dur}s ease-out ${at}s both`

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-[55] overflow-hidden"
      style={{
        background: PAPER,
        pointerEvents: opening ? 'none' : 'auto',
        opacity: opening ? 0 : 1,
        transition: `opacity ${T.exit}s ease-out`,
      }}
    >
      {layout && (
        <>
          {/* Crest: the line inks in, then the full-colour crest fades in over it. */}
          <div
            className="absolute"
            style={{ left: layout.crest.left, top: layout.crest.top, width: layout.crest.w }}
          >
            <div
              className="absolute inset-0"
              style={{ color: CREST_LINE.color, animation: `nr-intro-fade ${T.fillDur}s ease-out ${T.fill}s both` }}
            >
              <InkArt
                src={crestLineSrc}
                ratio={crestLineRatio}
                outline={CREST_OUTLINE}
                draw={{ ...DRAW, delay: `${T.line}s` }}
                style={{ opacity: CREST_LINE.opacity }}
              />
            </div>
            <div className="relative" style={{ filter: crestShadow }}>
              <Image
                src={crestSrc}
                alt=""
                width={1192}
                height={1328}
                priority
                className="block h-auto w-full"
                style={{ animation: fadeIn(T.fill, T.fillDur) }}
              />
            </div>
          </div>

          {/* Wordmark */}
          <Image
            src={wordmarkSrc}
            alt=""
            width={1252}
            height={463}
            priority
            className="absolute block h-auto"
            style={{
              left: layout.wordmark.left,
              top: layout.wordmark.top,
              width: layout.wordmark.w,
              maxWidth: 'none',
              animation: fadeIn(T.wordmark, T.wordmarkDur),
            }}
          />
        </>
      )}
    </div>
  )
}

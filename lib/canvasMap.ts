/**
 * The canvas map: every page has a fixed place on one large sheet, and moving between pages
 * moves the view across it (components/PageTransition.tsx). Positions are in page-sized
 * units from Home at the centre: x to the right, y down.
 *
 * The layout follows the home menu: its left-hand labels sit to the left of Home, its
 * right-hand labels to the right, in the same order top to bottom. Kept in step with the
 * Paper board "Canvas map — page transitions".
 *
 * `thumb` names the page's still in public/images/canvas/ (shown small while the view is
 * zoomed out). Retake them with: node scripts/canvas-shots.mjs
 */
export type CanvasPoint = { x: number; y: number }
type CanvasPage = CanvasPoint & { thumb: string }

export const CANVAS_MAP: Record<string, CanvasPage> = {
  '/': { x: 0, y: 0, thumb: 'home' },
  // Left of Home
  '/walls': { x: -1, y: -1.5, thumb: 'walls' },
  '/paintings': { x: -1, y: -0.5, thumb: 'paintings' },
  '/illustration': { x: -1, y: 0.5, thumb: 'illustration' },
  '/installations': { x: -1, y: 1.5, thumb: 'installations' },
  // Right of Home
  '/stage-design': { x: 1, y: -1.5, thumb: 'stage-design' },
  '/workshops': { x: 1, y: -0.5, thumb: 'workshops' },
  '/bio-contact': { x: 1, y: 0.5, thumb: 'bio-contact' },
  '/shop': { x: 1, y: 1.5, thumb: 'shop' },
}

/** Pages not on the map sit just below Home. */
const OFF_MAP: CanvasPoint = { x: 0, y: 1 }

/** The map key a path belongs to: its first segment, so sub-routes share their page's spot. */
export function canvasKey(path: string): string | null {
  const clean = path.split(/[?#]/)[0]
  if (clean === '' || clean === '/') return '/'
  const first = '/' + clean.split('/').filter(Boolean)[0]
  return first in CANVAS_MAP ? first : null
}

/** A path's place on the canvas. */
export function canvasPoint(path: string): CanvasPoint {
  const key = canvasKey(path)
  return key ? CANVAS_MAP[key] : OFF_MAP
}

/** The still for a map key. */
export const thumbSrc = (key: string) => `/images/canvas/${CANVAS_MAP[key].thumb}.webp`

/** The middle of the whole map, and its size in page units (frame edges included). */
export function canvasBounds() {
  const pts = Object.values(CANVAS_MAP)
  const xs = pts.map((p) => p.x)
  const ys = pts.map((p) => p.y)
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, spanX: x1 - x0, spanY: y1 - y0 }
}

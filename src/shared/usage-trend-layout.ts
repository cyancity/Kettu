/** Minimum reserved width for the trend chart's Y-axis label column. */
export const MIN_Y_AXIS_PAD_LEFT = 40

/** Horizontal gap between right-aligned Y-axis labels and the plot's left edge. */
export const Y_AXIS_LABEL_GAP = 8

/** Horizontal gap between the "now" dashed line and its label. */
export const NOW_LABEL_GAP = 5

/** US dollars, "$" in every language: Chinese would write "US$", which says it twice. */
export const USD_FORMAT = {
  style: 'currency',
  currency: 'USD',
  currencyDisplay: 'narrowSymbol',
} as const

interface CostAxisFormatters {
  whole: Intl.NumberFormat
  cents: Intl.NumberFormat
  subCent: Intl.NumberFormat
}

const costAxisFormatters = new Map<string, CostAxisFormatters>()

function getCostAxisFormatters(locale: string): CostAxisFormatters {
  let cached = costAxisFormatters.get(locale)
  if (!cached) {
    cached = {
      whole: new Intl.NumberFormat(locale, {
        ...USD_FORMAT,
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
      }),
      cents: new Intl.NumberFormat(locale, {
        ...USD_FORMAT,
        minimumFractionDigits: 0,
        maximumFractionDigits: 2,
      }),
      subCent: new Intl.NumberFormat(locale, {
        ...USD_FORMAT,
        minimumFractionDigits: 0,
        maximumFractionDigits: 4,
      }),
    }
    costAxisFormatters.set(locale, cached)
  }
  return cached
}

/**
 * Axis-only USD formatter for usage trend Y-axis ticks: uses `currencyDisplay: 'narrowSymbol'` in
 * every locale and drops trailing zeros (e.g. `$10`, `$2.5`, `$0.05`, `$1,250`). Sub-cent non-zero
 * ticks keep up to 4 significant decimal places so tiny scales never collapse to `$0`.
 */
export function formatCostAxis(amount: number, locale: string): string {
  const value = Number.isFinite(amount) ? (amount === 0 ? 0 : amount) : 0
  const abs = Math.abs(value)
  const fmts = getCostAxisFormatters(locale || 'en')
  if (abs === 0 || abs >= 100) return fmts.whole.format(value)
  if (abs < 0.01) return fmts.subCent.format(value)
  return fmts.cents.format(value)
}

/**
 * Fallback pixel-width estimate for caption-sized SVG labels when DOM text measurement is not yet
 * available (first synchronous layout or non-DOM tests).
 */
export function estimateAxisTextWidth(text: string, fontSizePx = 11): number {
  let units = 0
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0
    if (code <= 0x20 || ch === '\u00a0' || ch === '\u202f') {
      units += 0.3
    } else if (ch === '.' || ch === ',' || ch === ':' || ch === '·') {
      units += 0.32
    } else if (code >= 0x2e80) {
      // CJK / full-width glyphs
      units += 1.0
    } else if (ch >= 'A' && ch <= 'Z') {
      units += 0.72
    } else {
      units += 0.62
    }
  }
  return Math.ceil(units * fontSizePx)
}

/**
 * Computes the Y-axis label column width from the widest rendered label (or fallback estimate),
 * keeping at least `minPadLeft` (40px) as a floor.
 */
export function computeYAxisPadLeft(
  labels: readonly string[],
  options?: {
    measuredMaxWidth?: number
    minPadLeft?: number
    gap?: number
    fontSizePx?: number
  },
): number {
  const minPadLeft = options?.minPadLeft ?? MIN_Y_AXIS_PAD_LEFT
  const gap = options?.gap ?? Y_AXIS_LABEL_GAP
  const fontSizePx = options?.fontSizePx ?? 11
  const measured = options?.measuredMaxWidth ?? 0
  let maxWidth = Number.isFinite(measured) && measured > 0 ? measured : 0
  if (maxWidth <= 0) {
    for (const label of labels) {
      const w = estimateAxisTextWidth(label, fontSizePx)
      if (w > maxWidth) maxWidth = w
    }
  }
  return Math.max(minPadLeft, Math.ceil(maxWidth) + gap)
}

export interface AxisTextPlacement {
  x: number
  textAnchor: 'start' | 'middle' | 'end'
}

/** Horizontal span covered by an anchored text label of `width`. */
export interface LabelSpan {
  left: number
  right: number
}

/** The horizontal span an anchored label covers in the plot. */
export function labelSpan(placement: AxisTextPlacement, width: number): LabelSpan {
  const w = Math.max(0, width)
  if (placement.textAnchor === 'end') {
    return { left: placement.x - w, right: placement.x }
  }
  if (placement.textAnchor === 'middle') {
    return { left: placement.x - w / 2, right: placement.x + w / 2 }
  }
  return { left: placement.x, right: placement.x + w }
}

const PEAK_AVOID_GAP = 6

/**
 * Places the peak bar's value label horizontally so it stays centered over the peak bar when room
 * permits and pins flush to `[minX, maxX]` (falling back to `[0, maxX]` on very narrow plots) so
 * it never overflows the card or collides with the Y-axis column. When `avoid` is given and the
 * label would overlap that span, it moves to the nearest free side of `avoid` instead.
 */
export function placePeakLabel({
  centerX,
  labelWidth,
  minX,
  maxX,
  avoid,
}: {
  centerX: number
  labelWidth: number
  minX: number
  maxX: number
  avoid?: LabelSpan & { gap?: number }
}): AxisTextPlacement {
  const width = Math.max(0, labelWidth)
  const leftBound = Math.max(0, Math.min(minX, maxX))
  const rightBound = Math.max(leftBound, maxX)
  const span = rightBound - leftBound

  let placement: AxisTextPlacement
  if (width <= 0 || rightBound <= 0) {
    placement = { x: Math.min(Math.max(centerX, leftBound), rightBound), textAnchor: 'middle' }
  } else if (width > span) {
    if (centerX - width / 2 < 0) placement = { x: 0, textAnchor: 'start' }
    else if (centerX + width / 2 > rightBound) placement = { x: rightBound, textAnchor: 'end' }
    else placement = { x: centerX, textAnchor: 'middle' }
  } else if (centerX - width / 2 < leftBound) {
    placement = { x: leftBound, textAnchor: 'start' }
  } else if (centerX + width / 2 > rightBound) {
    placement = { x: rightBound, textAnchor: 'end' }
  } else {
    placement = { x: centerX, textAnchor: 'middle' }
  }

  if (!avoid || width <= 0) return placement
  const gap = avoid.gap ?? PEAK_AVOID_GAP
  const before = labelSpan(placement, width)
  if (before.right + gap <= avoid.left || before.left - gap >= avoid.right) return placement

  const leftX = avoid.left - gap
  const rightX = avoid.right + gap
  const candidates: { placement: AxisTextPlacement; center: number }[] = []
  if (leftX - width >= leftBound) {
    const candidate = { x: leftX, textAnchor: 'end' as const }
    const s = labelSpan(candidate, width)
    candidates.push({ placement: candidate, center: (s.left + s.right) / 2 })
  }
  if (rightX + width <= rightBound) {
    const candidate = { x: rightX, textAnchor: 'start' as const }
    const s = labelSpan(candidate, width)
    candidates.push({ placement: candidate, center: (s.left + s.right) / 2 })
  }
  if (candidates.length === 0) return placement
  const center = (before.left + before.right) / 2
  return candidates.reduce((best, candidate) =>
    Math.abs(candidate.center - center) < Math.abs(best.center - center) ? candidate : best,
  ).placement
}

/**
 * Places the "Now" / 「现在」 label beside the current-time vertical line: prefers the left side
 * of the line (`textAnchor: 'end'`), flips to the right side (`textAnchor: 'start'`) when near the
 * left edge of the plot, and clamps inside `[minX, maxX]` (or `[0, maxX]` if narrower than the
 * label) so it always stays inside the card.
 */
export function placeNowLabel({
  nowX,
  labelWidth,
  minX,
  maxX,
  gap = NOW_LABEL_GAP,
}: {
  nowX: number
  labelWidth: number
  minX: number
  maxX: number
  gap?: number
}): { x: number; textAnchor: 'start' | 'end' } {
  const width = Math.max(0, labelWidth)
  const leftBound = Math.max(0, Math.min(minX, maxX))
  const rightBound = Math.max(leftBound, maxX)

  const leftAnchorX = nowX - gap
  if (leftAnchorX - width >= leftBound && leftAnchorX <= rightBound) {
    return { x: leftAnchorX, textAnchor: 'end' }
  }

  const rightAnchorX = nowX + gap
  if (rightAnchorX >= leftBound && rightAnchorX + width <= rightBound) {
    return { x: rightAnchorX, textAnchor: 'start' }
  }

  if (rightBound - leftBound >= width) {
    return nowX - leftBound >= rightBound - nowX
      ? { x: leftBound, textAnchor: 'start' }
      : { x: rightBound, textAnchor: 'end' }
  }

  return nowX <= rightBound / 2 && width <= rightBound
    ? { x: 0, textAnchor: 'start' }
    : { x: rightBound, textAnchor: 'end' }
}

export type ReturnUnit = 'bp' | '%'

const centsFormatter = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

// Percent periods keep two decimals: at one, a quiet week reads as a wall of 0.0 %.
const returnUnits: Record<ReturnUnit, { multiplier: number, formatter: Intl.NumberFormat }> = {
  'bp': {
    multiplier: 10000,
    formatter: new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
  },
  '%': {
    multiplier: 100,
    formatter: centsFormatter
  }
}

const wholeFormatter = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })
const compactFormatter = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 3 })

/**
 * Sign and colour follow the rounded figure, so a value that displays as zero
 * carries neither a minus sign nor a profit or loss colour.
 */
export function signedNumber(value: number, formatter: Intl.NumberFormat) {
  const factor = 10 ** (formatter.resolvedOptions().maximumFractionDigits ?? 0)
  const magnitude = Math.round(Math.abs(value) * factor) / factor
  const sign = magnitude === 0 ? 0 : Math.sign(value)

  return {
    sign,
    text: `${sign < 0 ? '-' : ''}${formatter.format(magnitude)}`
  }
}

// The same dash that marks a missing value in the tables.
const missing = { sign: 0, text: '-' }

/** Whole dollars: portfolio amounts are large enough for cents to be noise. */
export function signedAmount(value: number | null | undefined) {
  return value === null || value === undefined ? missing : signedNumber(value, wholeFormatter)
}

/** With cents: the PnL of a single strategy can stay below a dollar. */
export function signedCents(value: number | null | undefined) {
  return value === null || value === undefined ? missing : signedNumber(value, centsFormatter)
}

export function signedReturn(ratio: number | null | undefined, unit: ReturnUnit) {
  if (ratio === null || ratio === undefined) return missing

  const { multiplier, formatter } = returnUnits[unit]
  const { sign, text } = signedNumber(ratio * multiplier, formatter)

  return { sign, text: `${text} ${unit}` }
}

/** Marks a profit with a plus sign, for figures that stand alone rather than in a table. */
export function withPlus({ sign, text }: { sign: number, text: string }) {
  return sign > 0 ? `+${text}` : text
}

/** Null when one of the values is unknown. */
export function sumOrNull(values: (number | null)[]) {
  return values.includes(null) ? null : values.reduce<number>((sum, value) => sum + value!, 0)
}

/** 1.235M, for chart axes. */
export function compactAmount(value: number) {
  return compactFormatter.format(value)
}

export function signClass(sign: number) {
  if (sign < 0) return 'text-pnl-down'
  if (sign > 0) return 'text-pnl-up'
  return 'text-muted'
}

/** A signed figure in its colour, for chart tooltips, which are HTML strings. */
export function pnlHtml(figure: { sign: number, text: string }) {
  return `<span class="${signClass(figure.sign)}">${withPlus(figure)}</span>`
}

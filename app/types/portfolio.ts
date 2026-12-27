export interface PortfolioDay {
  // UTC date, YYYY-MM-DD, or with the time for the points within a strategy's day.
  day: string
  // At the end of the day, or at the latest snapshot for today.
  nav: number
  // Net of deposits and withdrawals, or null when one of them could not be priced.
  pnl: number | null
  // Capital the PnL was made on, if known. Otherwise it is the NAV without the PnL.
  basis?: number
  // The snapshot the day ends at: for today, the latest one.
  snapshot_ts: string
  // The snapshot the PnL counts from, if known. After an outage or a pause it is days earlier.
  since_ts?: string
}

// What the charts offer, in days. The page loads the whole history once.
export const chartRanges = [
  { label: '3 months', value: 90 },
  { label: '6 months', value: 180 },
  { label: '1 year', value: 365 },
  { label: '2 years', value: 730 },
  { label: 'All time', value: Infinity }
]

/** Axis label of the day at `index`, with the year once the days span more than one. */
export function dayTick(days: { day: string }[], index: number) {
  const day = days[index]?.day ?? ''
  return day.slice(days.length > 365 && day.length === 10 ? 0 : 5)
}

/**
 * PnL over the days that start with `period`: a date, a YYYY-MM month, a YYYY year, or
 * by default all of them. Null without any such day, or when one of them has no PnL.
 */
export function periodPnl(days: PortfolioDay[], period = '') {
  const periodDays = days.filter(({ day }) => day.startsWith(period))
  if (!periodDays.length || periodDays.some(({ pnl }) => pnl === null)) return null

  return {
    value: periodDays.reduce((sum, { pnl }) => sum + pnl!, 0),
    ratio: compoundedReturn(periodDays)
  }
}

// Without PnL it is zero, even on a day without any capital. Otherwise unknown (NaN) without capital or PnL.
function dayReturn({ nav, pnl, basis = nav - (pnl ?? 0) }: PortfolioDay) {
  if (pnl === 0) return 0
  return pnl !== null && basis > 0 ? pnl / basis : NaN
}

const known = (value: number) => Number.isFinite(value) ? value : null

/**
 * The daily returns compounded, or null when one of them is unknown. Every day counts on its own
 * capital, so money paid in or taken out does not change the return.
 */
export function compoundedReturn(days: PortfolioDay[]) {
  return known(days.reduce((level, day) => level * (1 + dayReturn(day)), 1) - 1)
}

/** Largest fall of the compounded daily returns from a peak, so a withdrawal is not a drawdown. */
export function maxDrawdown(days: PortfolioDay[]) {
  let level = 1
  let peak = 1
  let drawdown = 0

  for (const day of days) {
    level *= 1 + dayReturn(day)
    peak = Math.max(peak, level)
    drawdown = Math.min(drawdown, level / peak - 1)
  }

  return known(drawdown)
}

/** Mean over standard deviation of the daily returns, scaled to a year of 365 days. */
export function sharpeRatio(days: PortfolioDay[]) {
  const returns = days.map(dayReturn)
  const mean = returns.reduce((sum, ratio) => sum + ratio, 0) / returns.length
  const variance = returns.reduce((sum, ratio) => sum + (ratio - mean) ** 2, 0) / (returns.length - 1)

  return known(mean / Math.sqrt(variance) * Math.sqrt(365))
}

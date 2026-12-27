export interface PortfolioDay {
  // UTC date, YYYY-MM-DD.
  day: string
  // At the end of the day, or at the latest snapshot for today.
  nav: number
  // Net of deposits and withdrawals, or null when one of them could not be priced.
  pnl: number | null
  // The snapshot the day ends at: for today, the latest one.
  snapshot_ts: string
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
  return days[index]?.day.slice(days.length > 365 ? 0 : 5) ?? ''
}

/**
 * PnL over the days that start with `period`: a date, a YYYY-MM month, a YYYY year, or
 * by default all of them. Null without any such day, or when one of them has no PnL.
 * The ratio is Modified Dietz, as on the strategies page, at daily resolution: the
 * capital base is the average NAV without the PnL made so far, so a transfer counts
 * from the day it was made.
 */
export function periodPnl(days: PortfolioDay[], period = '') {
  const periodDays = days.filter(({ day }) => day.startsWith(period))
  if (!periodDays.length) return null

  let value = 0
  let capital = 0

  for (const { nav, pnl } of periodDays) {
    if (pnl === null) return null
    value += pnl
    capital += nav - value
  }

  return {
    value,
    ratio: capital > 0 ? value / (capital / periodDays.length) : null
  }
}

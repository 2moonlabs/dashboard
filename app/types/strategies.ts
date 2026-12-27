import type { AccountRef } from './accounts'
import { accountRefKey } from './accounts'
import { compoundedReturn } from './portfolio'

export interface Strategy {
  id: number
  strategy_name: string
  tags: string[]
  active: boolean
}

export interface StrategyServer {
  id: number
  strategy_id: number
  server: string
  label: string
  url: string
}

export interface StrategyAccount extends AccountRef {
  id: number
  strategy_id: number
  asset: string | null
}

// A deposit into the strategy in USD, or a withdrawal when negative. Null when its
// coin has no price.
export interface StrategyTransfer {
  ts: string
  value: number | null
}

export interface StrategyPoint {
  snapshot_ts: string
  total: number
}

export type StrategyPeriod = 'today' | 'this_week' | 'this_month' | 'this_quarter' | 'this_year' | 'all_time'

export const strategyPeriods: { label: string, value: StrategyPeriod, start: (latest: Date) => Date }[] = [
  { label: 'Today', value: 'today', start: utcStartOfDay },
  { label: 'This week', value: 'this_week', start: utcStartOfWeek },
  { label: 'This month', value: 'this_month', start: utcStartOfMonth },
  { label: 'This quarter', value: 'this_quarter', start: utcStartOfQuarter },
  { label: 'This year', value: 'this_year', start: utcStartOfYear },
  { label: 'All time', value: 'all_time', start: () => new Date(0) }
]

export interface StrategyPeriodPnl {
  value: number
  // The first total of the period, which the PnL counts from.
  open: StrategyPoint
}

export interface StrategySnapshot {
  snapshot_ts: string
  total: number | null
  today: StrategyPeriodPnl | null
  this_week: StrategyPeriodPnl | null
  this_month: StrategyPeriodPnl | null
  this_quarter: StrategyPeriodPnl | null
  this_year: StrategyPeriodPnl | null
  all_time: StrategyPeriodPnl | null
  last_order_placed_at: string | null
  last_trade_filled_at: string | null
}

export interface StrategyWithAccounts extends Strategy {
  first_snapshot_ts: string | null
  accounts: StrategyAccount[]
  servers: StrategyServer[]
  transfers: StrategyTransfer[]
  // The first total since the period asked for, then the last one of every day.
  history: StrategyPoint[]
  snapshot: StrategySnapshot | null
}

export interface NewStrategyAccountInput extends AccountRef {
  assets: string[]
}

export interface NewStrategyServerInput {
  server: string
  label: string
  url: string
}

export interface NewStrategyInput {
  strategy_name: string
  tags: string[]
  active: boolean
  accounts: NewStrategyAccountInput[]
  servers: NewStrategyServerInput[]
}

export interface UpdateStrategyInput {
  id: number
  strategy_name: string
  active: boolean
  tags: string[]
  servers: NewStrategyServerInput[]
}

/**
 * PnL from one snapshot to a later one, with the average capital in between. Null when a
 * transfer in between has no price.
 */
export function pnlBetween(open: StrategyPoint, close: StrategyPoint, transfers: StrategyTransfer[]) {
  const closeTs = Date.parse(close.snapshot_ts)
  const span = closeTs - Date.parse(open.snapshot_ts)
  let value = close.total - open.total
  let basis = open.total

  for (const transfer of transfers) {
    const invested = closeTs - Date.parse(transfer.ts)
    // The opening total already includes the transfers up to it.
    if (invested < 0 || invested >= span) continue
    if (transfer.value === null) return null

    value -= transfer.value
    basis += transfer.value * invested / span
  }

  return { value, basis }
}

// The run at midnight closes the day before. It is stamped a moment late.
const utcDay = (snapshotTs: string) => new Date(Date.parse(snapshotTs) - 5 * 60 * 1000).toISOString().slice(0, 10)

/**
 * The last point of each `label`, by default of each day, with the PnL since the one before.
 * The first point is only what they start from.
 */
export function strategyDays(points: StrategyPoint[], transfers: StrategyTransfer[], label = utcDay) {
  const byLabel = new Map(points.slice(1).map(point => [label(point.snapshot_ts), point]))
  let open = points[0]!

  return [...byLabel].map(([day, close]) => {
    const pnl = pnlBetween(open, close, transfers)
    // Emptied and funded again over a pause of days, a strategy has next to no capital on average.
    const paused = Date.parse(close.snapshot_ts) - Date.parse(open.snapshot_ts) > 25 * 60 * 60 * 1000
    const basis = pnl && paused ? Math.max(pnl.basis, Math.min(open.total, close.total - pnl.value)) : pnl?.basis
    const since_ts = open.snapshot_ts
    open = close

    return { day, nav: close.total, pnl: pnl?.value ?? null, basis, snapshot_ts: close.snapshot_ts, since_ts }
  })
}

/** The curve of a history: its opening total, then the last one of every step. */
export function historyCurve({ step, points, transfers }: { step: string, points: StrategyPoint[], transfers: StrategyTransfer[] }) {
  const minute = (ts: string) => utcTime(ts).slice(0, 16)
  const { snapshot_ts, total } = points[0]!

  return [
    { day: minute(snapshot_ts), nav: total, pnl: 0, snapshot_ts },
    ...strategyDays(points, transfers, step === '24 hours' ? undefined : minute)
  ]
}

/**
 * The days of several strategies as if they were one. What a strategy starts with later on is
 * paid in then. While it has no snapshots, it keeps its last total, so its capital still counts.
 */
function combinedDays(strategies: Pick<StrategyWithAccounts, 'history' | 'transfers'>[]) {
  const events = strategies.flatMap(({ history, transfers }, index) => [
    ...transfers.map(({ ts, value }) => ({ index, ts, moved: value, total: null })),
    ...history.map(({ snapshot_ts, total }) => ({ index, ts: snapshot_ts, moved: null, total }))
  ].map(event => ({ ...event, time: Date.parse(event.ts) }))).sort((a, b) => a.time - b.time)
  const totals: number[] = []
  const points = new Map<number, StrategyPoint>()

  for (const { index, ts, time, moved, total } of events) {
    totals[index] = total ?? totals[index]! + moved!
    if (total !== null) points.set(time, { snapshot_ts: ts, total: totals.reduce((sum, total) => sum + total) })
  }

  return strategyDays([...points.values()], strategies.flatMap(({ history: [open], transfers }) =>
    [{ ts: open!.snapshot_ts, value: open!.total }, ...transfers]
  ))
}

/**
 * PnL and return over a period of one strategy, or of several taken together. One without PnL
 * for the period (a transfer that could not be priced, say) is left out. The return is null
 * until the history reaches back that far.
 */
export function strategiesPnl(strategies: StrategyWithAccounts[], period: StrategyPeriod) {
  const counted = strategies.flatMap(({ snapshot, history, transfers }) => {
    const pnl = snapshot?.[period]
    if (!pnl) return []

    const openTime = Date.parse(pnl.open.snapshot_ts)
    return {
      value: pnl.value,
      loaded: history.length > 0 && Date.parse(history[0]!.snapshot_ts) <= openTime,
      history: [pnl.open, ...history.filter(({ snapshot_ts }) => Date.parse(snapshot_ts) > openTime)],
      transfers: transfers.filter(({ ts }) => Date.parse(ts) > openTime)
    }
  })
  if (!counted.length) return null

  return {
    value: counted.reduce((sum, { value }) => sum + value, 0),
    ratio: counted.every(({ loaded }) => loaded) ? compoundedReturn(combinedDays(counted)) : null
  }
}

export function normalizeStrategyTags(tags: string[]) {
  return [...new Set(tags.map(tag => tag.trim()).filter(Boolean))]
}

export function normalizeStrategyAssets(assets: string[]) {
  return [...new Set(assets.map(asset => asset.trim().toUpperCase()).filter(Boolean))]
}

export function strategyAccountAssetKey(account: AccountRef, asset: string | null) {
  return `${accountRefKey(account)}:${asset ?? ''}`
}

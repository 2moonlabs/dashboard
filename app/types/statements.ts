import type { VNode } from 'vue'
import { accountRefKey, compareAccounts, type AccountRef } from './accounts'
import type { PortfolioDay } from './portfolio'

/** A day or month of an account, or of several as if they were one. A month has its first date as `day`. */
export interface StatementFigures extends PortfolioDay {
  // Paid in less paid out, also from and to other accounts, and what a new account starts with. Null when the PnL is.
  transfer: number | null
  basis: number
}

export type StatementPeriod = AccountRef & StatementFigures

/** An account, or the total of several with its label. */
export interface StatementRow {
  account?: AccountRef
  label?: string
  periods: StatementFigures[]
}

export interface StatementColumn {
  id: string
  header: string | (() => VNode)
  // From the periods of a row.
  value: (row: StatementFigures[]) => number | null | undefined
  // A profit or loss, which is coloured by its sign.
  pnl?: boolean
  class?: string
}

function combinedPeriods(periods: StatementFigures[]): StatementFigures[] {
  return [...Map.groupBy(periods, ({ day }) => day)].map(([day, parts]) => ({
    day,
    nav: sumOrNull(parts.map(({ nav }) => nav))!,
    transfer: sumOrNull(parts.map(({ transfer }) => transfer)),
    pnl: sumOrNull(parts.map(({ pnl }) => pnl)),
    basis: sumOrNull(parts.map(({ basis }) => basis))!,
    snapshot_ts: parts[0]!.snapshot_ts
  }))
}

// An unknown figure can be of any size.
const hasMoney = ({ nav, transfer, pnl, basis }: StatementFigures) =>
  [nav, transfer, pnl, basis].some(value => Math.abs(value ?? Infinity) >= 1)

/**
 * A row for each account, a total after those of a connector with several, and one of all at the end.
 * An account that never has a dollar in any figure is left out.
 */
export function statementRows(periods: StatementPeriod[]): StatementRow[] {
  const accounts = [...Map.groupBy(periods, accountRefKey).values()]
    .filter(own => own.some(hasMoney))
    .sort(([a], [b]) => compareAccounts(a!, b!))
  if (!accounts.length) return []

  const connectors = [...Map.groupBy(accounts, ([first]) => first!.connector)]

  return [
    ...connectors.flatMap(([connector, onConnector]) => [
      ...onConnector.map(own => ({ account: own[0], periods: own })),
      ...(connectors.length > 1 && onConnector.length > 1 ? [{ label: `${connector} total`, periods: combinedPeriods(onConnector.flat()) }] : [])
    ]),
    { label: 'Total', periods: combinedPeriods(accounts.flat()) }
  ]
}

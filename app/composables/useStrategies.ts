import { z } from 'zod'
import type { Database } from '~/types/database.types'
import type {
  Strategy,
  StrategyPeriod,
  StrategySnapshot,
  StrategyTransfer,
  StrategyWithAccounts
} from '~/types/strategies'
import { pnlBetween, strategyPeriods } from '~/types/strategies'
import { compareAccounts } from '~/types/accounts'

const StrategyRowSchema = z.object({
  id: z.number(),
  strategy_name: z.string().min(1),
  tags: z.array(z.string()),
  active: z.boolean(),
  accounts: z.array(AccountRefSchema),
  instances: z.array(z.object({
    id: z.number(),
    instance: z.string(),
    label: z.string(),
    url: z.string()
  })),
  strategy_snapshots: z.array(z.object({ snapshot_ts: z.string().min(1) }))
}).transform(({ accounts, strategy_snapshots, ...strategy }) => ({
  ...strategy,
  accounts: accounts.sort(compareAccounts),
  first_snapshot_ts: strategy_snapshots[0]?.snapshot_ts ?? null
}))

const StrategyRowsSchema = z.array(StrategyRowSchema)

const StrategySnapshotRowSchema = z.object({
  snapshot_ts: z.string().min(1),
  strategy_id: z.number(),
  // Null when a collector run failed, which is distinct from a real zero balance.
  // A missing or empty value is still rejected rather than treated as a failure.
  total: z.number().nullable(),
  last_order_placed_at: z.string().nullable(),
  last_trade_filled_at: z.string().nullable()
})

const StrategySnapshotRowsSchema = z.array(StrategySnapshotRowSchema)

const StrategyBaselineSchema = z.object({
  snapshot_ts: z.string().min(1),
  total: z.number()
})

const StrategyBaselineRowsSchema = z.array(z.object({
  id: z.number(),
  strategy_snapshots: z.array(StrategyBaselineSchema)
}))

const StrategyFlowRowsSchema = z.array(z.object({
  strategy_id: z.number(),
  ts: z.string().min(1),
  value: z.number().nullable()
}))

type ParsedStrategySnapshotRow = z.output<typeof StrategySnapshotRowSchema>
type StrategyBaseline = z.output<typeof StrategyBaselineSchema>

function compareStrategies(a: Strategy, b: Strategy) {
  return Number(b.active) - Number(a.active)
    || a.strategy_name.localeCompare(b.strategy_name)
    || a.id - b.id
}

function buildSnapshot(
  row: ParsedStrategySnapshotRow,
  baselinesByPeriod: Record<StrategyPeriod, Map<number, StrategyBaseline>>,
  transfers: StrategyTransfer[]
): StrategySnapshot {
  const { snapshot_ts, total } = row
  const periodPnl = (period: StrategyPeriod) => {
    const open = baselinesByPeriod[period].get(row.strategy_id)
    // Guard explicitly: arithmetic would silently coerce a null total into a zero.
    if (!open || total === null) return null

    const pnl = pnlBetween(open, { snapshot_ts, total }, transfers)
    return pnl && { value: pnl.value, open }
  }

  return {
    snapshot_ts,
    total,
    today: periodPnl('today'),
    this_week: periodPnl('this_week'),
    this_month: periodPnl('this_month'),
    this_quarter: periodPnl('this_quarter'),
    this_year: periodPnl('this_year'),
    all_time: periodPnl('all_time'),
    last_order_placed_at: row.last_order_placed_at,
    last_trade_filled_at: row.last_trade_filled_at
  }
}

/** With `historySince`, each strategy has its daily history since that period began, or this week if that was earlier. */
export function useStrategies(key = 'strategies', historySince?: Ref<StrategyPeriod>) {
  const supabase = useSupabaseClient()
  const fetchHistory = useFetchStrategyHistory()

  return useAsyncData<StrategyWithAccounts[]>(
    key,
    async () => {
      const [
        { data: strategyData, error: strategyError },
        { data: latestSnapshot, error: latestError }
      ] = await Promise.all([
        supabase
          .from('strategies')
          .select(`
            id, strategy_name, tags, active,
            accounts:strategy_accounts(connector, account_user, account_name, account_type),
            instances:strategy_instances(id, instance, label, url),
            strategy_snapshots(snapshot_ts)
          `)
          .is('accounts.removed_at', null)
          .order('id', { referencedTable: 'instances' })
          .order('snapshot_ts', { referencedTable: 'strategy_snapshots', ascending: true })
          .limit(1, { referencedTable: 'strategy_snapshots' }),
        supabase
          .from('strategy_snapshots')
          .select('snapshot_ts')
          .order('snapshot_ts', { ascending: false })
          .limit(1)
          .maybeSingle()
      ])

      if (strategyError) throw strategyError
      if (latestError) throw latestError

      const strategies = StrategyRowsSchema.parse(strategyData ?? []).sort(compareStrategies)
      if (!latestSnapshot) {
        return strategies.map(strategy => ({ ...strategy, transfers: [], history: [], snapshot: null }))
      }

      const latestDate = new Date(latestSnapshot.snapshot_ts)
      const todayStart = utcStartOfDay(latestDate)
      const weekStart = utcStartOfWeek(latestDate)
      const monthStart = utcStartOfMonth(latestDate)
      const quarterStart = utcStartOfQuarter(latestDate)
      const yearStart = utcStartOfYear(latestDate)
      const strategyIds = strategies.map(strategy => strategy.id)
      const historyStart = strategyPeriods.find(({ value }) => value === historySince?.value)?.start

      // The embedded limit applies per strategy, so each one gets its own first
      // snapshot of the period, however many rows the others have. Failed collector
      // runs store a null total and are skipped.
      const fetchBaselines = async (periodStart: Date) => {
        const { data, error } = await supabase
          .from('strategies')
          .select('id, strategy_snapshots(snapshot_ts, total)')
          .gte('strategy_snapshots.snapshot_ts', periodStart.toISOString())
          .lte('strategy_snapshots.snapshot_ts', latestSnapshot.snapshot_ts)
          .not('strategy_snapshots.total', 'is', null)
          .order('snapshot_ts', { referencedTable: 'strategy_snapshots', ascending: true })
          .limit(1, { referencedTable: 'strategy_snapshots' })

        if (error) throw error

        return new Map(StrategyBaselineRowsSchema.parse(data ?? []).flatMap(
          strategy => strategy.strategy_snapshots.map(baseline => [strategy.id, baseline] as const)
        ))
      }

      const [
        { data: latestSnapshotData, error: latestSnapshotError },
        todayBaselines,
        weekBaselines,
        monthBaselines,
        quarterBaselines,
        yearBaselines,
        allTimeBaselines,
        flows,
        histories
      ] = await Promise.all([
        supabase
          .from('strategy_snapshots')
          .select('snapshot_ts, strategy_id, total, last_order_placed_at, last_trade_filled_at')
          .eq('snapshot_ts', latestSnapshot.snapshot_ts)
          .in('strategy_id', strategyIds),
        fetchBaselines(todayStart),
        fetchBaselines(weekStart),
        fetchBaselines(monthStart),
        fetchBaselines(quarterStart),
        fetchBaselines(yearStart),
        fetchBaselines(new Date(0)),
        fetchAllRows(StrategyFlowRowsSchema, (from, to) => supabase
          .from('strategy_flows')
          .select('strategy_id, ts, value')
          .lte('ts', latestSnapshot.snapshot_ts)
          .order('ts')
          .order('strategy_id')
          .order('value')
          .range(from, to)),
        historyStart && fetchHistory(strategyIds, Math.min(+historyStart(latestDate), +weekStart), latestSnapshot.snapshot_ts, '24 hours')
      ])

      if (latestSnapshotError) throw latestSnapshotError

      const baselinesByPeriod = {
        today: todayBaselines,
        this_week: weekBaselines,
        this_month: monthBaselines,
        this_quarter: quarterBaselines,
        this_year: yearBaselines,
        all_time: allTimeBaselines
      }

      const snapshotsByStrategy = new Map(StrategySnapshotRowsSchema.parse(latestSnapshotData ?? [])
        .map(snapshot => [snapshot.strategy_id, snapshot]))
      const transfersByStrategy = Map.groupBy(flows, ({ strategy_id }) => strategy_id)

      return strategies.map((strategy) => {
        const snapshot = snapshotsByStrategy.get(strategy.id)
        const transfers = transfersByStrategy.get(strategy.id) ?? []

        return {
          ...strategy,
          transfers,
          history: histories?.get(strategy.id) ?? [],
          snapshot: snapshot ? buildSnapshot(snapshot, baselinesByPeriod, transfers) : null
        }
      })
    },
    { default: () => [], watch: historySince && [historySince] }
  )
}

/** Adds a strategy, or edits the one with the id, with all of its accounts and instances. */
export function useSaveStrategy() {
  const supabase = useSupabaseClient()

  return async (args: Database['public']['Functions']['save_strategy']['Args']) => {
    const { error } = await supabase.rpc('save_strategy', args)
    if (error) throw error
  }
}

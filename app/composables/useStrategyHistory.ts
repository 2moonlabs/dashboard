import { z } from 'zod'
import type { Account } from '~/types/accounts'
import { strategyPeriods, type StrategyPeriod, type StrategyPoint, type StrategyWithAccounts } from '~/types/strategies'

type AccountSnapshotRow = {
  snapshot_ts: string
  connector: string
  account_user: string
  account_name: string
  account_type: string
  total: number | null
}

interface HistoryDatabase {
  public: {
    Tables: {
      account_snapshots: {
        Row: AccountSnapshotRow
        Insert: AccountSnapshotRow
        Update: Partial<AccountSnapshotRow>
        Relationships: []
      }
    }
    Views: Record<string, never>
    Functions: {
      strategy_history: {
        Args: { p_strategy_ids: number[], p_since: string, p_until: string, p_step: string }
        Returns: { strategy_id: number, points: StrategyPoint[] }[]
      }
      account_history: {
        Args: {
          p_connector: string
          p_account_user: string
          p_account_name: string
          p_account_type: string
          p_since: string
          p_until: string
          p_step: string
        }
        Returns: StrategyPoint[]
      }
    }
  }
}

const PointSchema = z.object({
  snapshot_ts: z.string().min(1),
  total: z.number()
})

const StrategyHistorySchema = z.array(z.object({
  strategy_id: z.number(),
  points: z.array(PointSchema)
}))

/** Loads the totals of each strategy: the first one in the time span, then the last one of every step. */
export function useFetchStrategyHistory() {
  const supabase = useSupabaseClient<HistoryDatabase>()

  return async (strategyIds: number[], since: number, until: string, step: string) => {
    const { data, error } = await supabase.rpc('strategy_history', {
      p_strategy_ids: strategyIds,
      p_since: new Date(since).toISOString(),
      p_until: until,
      p_step: step
    })
    if (error) throw error

    return new Map(StrategyHistorySchema.parse(data ?? []).map(({ strategy_id, points }) => [strategy_id, points]))
  }
}

// Up to how many days each step is used: a short period needs a finer one for its chart.
const steps = [
  { step: '10 minutes', days: 1 },
  { step: '1 hour', days: 31 },
  { step: '24 hours', days: Infinity }
]

/** Where the totals from `first` to `latest` are read from for the period, and in which steps. */
function historySpan(period: StrategyPeriod, first: string, latest: string) {
  const end = new Date(latest)
  const { start } = strategyPeriods.find(({ value }) => value === period)!
  const since = Math.max(start(end).getTime(), Date.parse(first))
  const days = (end.getTime() - since) / (24 * 60 * 60 * 1000)

  return { since, step: steps.find(step => days <= step.days)!.step }
}

/**
 * The totals of a strategy over the period, with its transfers. They end at the snapshot the
 * strategy was loaded with, and so match its figures.
 */
export function useStrategyHistory(strategy: Ref<StrategyWithAccounts | undefined>, period: Ref<StrategyPeriod>) {
  const fetchHistory = useFetchStrategyHistory()

  return useAsyncData(
    'strategy-history',
    async () => {
      if (!strategy.value?.snapshot || !strategy.value.first_snapshot_ts) return null

      const { id, snapshot, first_snapshot_ts, transfers } = strategy.value
      const { value } = period
      const { since, step } = historySpan(value, first_snapshot_ts, snapshot.snapshot_ts)
      const histories = await fetchHistory([id], since, snapshot.snapshot_ts, step)

      return { period: value, step, points: histories.get(id) ?? [], transfers }
    },
    { watch: [strategy, period] }
  )
}

/**
 * The totals of an account over the period, with its transfers between the first and the last of
 * them, and the assets behind the last one.
 */
export function useAccountHistory(account: Ref<Account | undefined>, period: Ref<StrategyPeriod>) {
  const supabase = useSupabaseClient<HistoryDatabase>()
  const fetchTransfers = useFetchStrategyTransfers()
  const fetchAssets = useFetchSnapshotAssets()

  return useAsyncData(
    'account-history',
    async () => {
      if (!account.value) return null

      const { connector, account_user, account_name, account_type } = account.value
      const accountRef = { connector, account_user, account_name, account_type }
      const { value } = period
      const snapshots = () => supabase.from('account_snapshots').select('snapshot_ts')
      const [first, latest] = await Promise.all([
        snapshots()
          .match(accountRef)
          .not('total', 'is', null)
          .order('snapshot_ts')
          .limit(1)
          .maybeSingle(),
        // Of all accounts, so that Today is today for one that could not be read, too.
        snapshots()
          .order('snapshot_ts', { ascending: false })
          .limit(1)
          .maybeSingle()
      ])
      if (first.error) throw first.error
      if (latest.error) throw latest.error
      if (!first.data || !latest.data) return null

      const p_until = latest.data.snapshot_ts
      const { since, step } = historySpan(value, first.data.snapshot_ts, p_until)
      const p_since = new Date(since).toISOString()
      const [{ data, error }, transfersOf, latestAssets] = await Promise.all([
        supabase.rpc('account_history', {
          p_connector: connector,
          p_account_user: account_user,
          p_account_name: account_name,
          p_account_type: account_type,
          p_since,
          p_until,
          p_step: step
        }),
        // Valued like the ones of a strategy that has all assets of the account.
        fetchTransfers(
          [{ id: 0, strategy_id: 0, ...accountRef, asset: null }],
          new Map([[0, { snapshot_ts: p_since }]]),
          p_until
        ),
        fetchAssets(p_until, accountRef)
      ])
      if (error) throw error

      const points = z.array(PointSchema).parse(data ?? [])
      const [open, close] = [points[0], points.at(-1)]
      const transfers = transfersOf(0).filter(({ ts }) => open && close
        && Date.parse(ts) > Date.parse(open.snapshot_ts) && Date.parse(ts) <= Date.parse(close.snapshot_ts))
      // The last total is an earlier one when the latest run could not read the account.
      const assets = close && close.snapshot_ts !== p_until
        ? await fetchAssets(close.snapshot_ts, accountRef)
        : latestAssets

      return { account: accountRef, period: value, step, points, transfers, assets }
    },
    { watch: [account, period] }
  )
}

/** The period a page shows, kept in its address. */
export function usePeriodQuery() {
  const route = useRoute()

  return computed<StrategyPeriod>({
    get: () => strategyPeriods.find(({ value }) => value === route.query.period)?.value ?? 'this_month',
    set: value => navigateTo({ query: { period: value } }, { replace: true })
  })
}

import { z } from 'zod'
import { strategyPeriods, type StrategyPeriod, type StrategyPoint, type StrategyWithAccounts } from '~/types/strategies'

interface StrategyHistoryDatabase {
  public: {
    Tables: Record<string, never>
    Views: Record<string, never>
    Functions: {
      strategy_history: {
        Args: { p_strategy_ids: number[], p_since: string, p_until: string, p_step: string }
        Returns: { strategy_id: number, points: StrategyPoint[] }[]
      }
    }
  }
}

const StrategyHistorySchema = z.array(z.object({
  strategy_id: z.number(),
  points: z.array(z.object({
    snapshot_ts: z.string().min(1),
    total: z.number()
  }))
}))

/** Loads the totals of each strategy: the first one in the time span, then the last one of every step. */
export function useFetchStrategyHistory() {
  const supabase = useSupabaseClient<StrategyHistoryDatabase>()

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
      const { value, start } = strategyPeriods.find(({ value }) => value === period.value)!
      const latest = new Date(snapshot.snapshot_ts)
      const since = Math.max(start(latest).getTime(), Date.parse(first_snapshot_ts))
      const days = (latest.getTime() - since) / (24 * 60 * 60 * 1000)
      const { step } = steps.find(step => days <= step.days)!
      const histories = await fetchHistory([id], since, snapshot.snapshot_ts, step)

      return { period: value, step, points: histories.get(id) ?? [], transfers }
    },
    { watch: [strategy, period] }
  )
}

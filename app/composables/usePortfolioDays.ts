import { z } from 'zod'
import type { PortfolioDay } from '~/types/portfolio'
import type { StatementPeriod } from '~/types/statements'

interface PortfolioDatabase {
  public: {
    Tables: Record<string, never>
    Views: Record<string, never>
    Functions: {
      portfolio_daily: {
        Args: { p_since: string }
        Returns: PortfolioDay[]
      }
      account_statements: {
        Args: { p_since: string, p_period: string, p_until?: string }
        Returns: StatementPeriod[]
      }
    }
  }
}

const PortfolioDaySchema = z.object({
  day: z.string().min(1),
  nav: z.number(),
  pnl: z.number().nullable(),
  basis: z.number(),
  snapshot_ts: z.string().min(1)
})

const StatementPeriodSchema = PortfolioDaySchema.extend({
  connector: z.string().min(1),
  account_user: z.string().min(1),
  account_name: z.string().min(1),
  account_type: z.string().min(1),
  transfer: z.number().nullable()
})

/** All accounts by UTC day, since the first snapshot. */
export function usePortfolioDays() {
  const supabase = useSupabaseClient<PortfolioDatabase>()

  return useAsyncData<PortfolioDay[]>(
    'portfolio-days',
    // Aggregated in the database: the raw snapshots run to thousands of rows a day.
    // The first snapshot is from May 2026; the empty days before it are left out there.
    () => fetchAllRows(z.array(PortfolioDaySchema), (from, to) => supabase
      .rpc('portfolio_daily', { p_since: '2026-01-01' })
      .order('day')
      .range(from, to)),
    { default: () => [] }
  )
}

/** Every account by UTC day or month, over the dates that `span` gives. */
export function useAccountStatements(period: 'day' | 'month', span: () => { p_since: string, p_until?: string }) {
  const supabase = useSupabaseClient<PortfolioDatabase>()

  return useAsyncData<StatementPeriod[]>(
    `account-statements-${period}`,
    () => {
      const args = { ...span(), p_period: period }

      return fetchAllRows(z.array(StatementPeriodSchema), (from, to) => supabase
        .rpc('account_statements', args)
        .order('day')
        .order('connector')
        .order('account_user')
        .order('account_name')
        .order('account_type')
        .range(from, to))
    },
    { default: () => [], watch: [span] }
  )
}

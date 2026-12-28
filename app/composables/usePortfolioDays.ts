import { z } from 'zod'
import type { PortfolioDay } from '~/types/portfolio'

interface PortfolioDatabase {
  public: {
    Tables: Record<string, never>
    Views: Record<string, never>
    Functions: {
      portfolio_daily: {
        Args: { p_since: string }
        Returns: PortfolioDay[]
      }
    }
  }
}

const PortfolioDaysSchema = z.array(z.object({
  day: z.string().min(1),
  nav: z.number(),
  pnl: z.number().nullable(),
  basis: z.number(),
  snapshot_ts: z.string().min(1)
}))

/** All accounts by UTC day, since the first snapshot. */
export function usePortfolioDays() {
  const supabase = useSupabaseClient<PortfolioDatabase>()

  return useAsyncData<PortfolioDay[]>(
    'portfolio-days',
    // Aggregated in the database: the raw snapshots run to thousands of rows a day.
    // The first snapshot is from May 2026; the empty days before it are left out there.
    () => fetchAllRows(PortfolioDaysSchema, (from, to) => supabase
      .rpc('portfolio_daily', { p_since: '2026-01-01' })
      .order('day')
      .range(from, to)),
    { default: () => [] }
  )
}

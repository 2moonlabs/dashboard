import { z } from 'zod'
import { chartRanges, type PortfolioDay } from '~/types/portfolio'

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
  snapshot_ts: z.string().min(1)
}))

/** All accounts by UTC day, as far back as the longest chart range. */
export function usePortfolioDays() {
  const supabase = useSupabaseClient<PortfolioDatabase>()

  return useAsyncData<PortfolioDay[]>(
    'portfolio-days',
    async () => {
      const since = new Date()
      since.setUTCDate(since.getUTCDate() - Math.max(...chartRanges.map(({ value }) => value)))

      // Aggregated in the database: the raw snapshots run to thousands of rows a day.
      const { data, error } = await supabase.rpc('portfolio_daily', {
        p_since: since.toISOString().slice(0, 10)
      })

      if (error) throw error

      return PortfolioDaysSchema.parse(data)
    },
    { default: () => [] }
  )
}

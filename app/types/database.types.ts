import type { FundingRate } from './index'
import type { AccountRef, AccountSnapshotAsset, AccountTransfer, AccountVolume, NewAccountTransferInput } from './accounts'
import type { PortfolioDay } from './portfolio'
import type { StatementPeriod } from './statements'
import type { Strategy, StrategyInstance, StrategyPoint, StrategyTransfer } from './strategies'

// Supabase does not accept an interface as a row, so its fields are picked into a type.
type Table<Row, Relationships = [], Insert = never> = {
  Row: Pick<Row, keyof Row>
  Insert: Pick<Insert, keyof Insert>
  Update: never
  Relationships: Relationships
}

// Lets a query load the rows of a strategy along with it.
type OfStrategy<Name extends string> = [{
  foreignKeyName: Name
  columns: ['strategy_id']
  isOneToOne: false
  referencedRelation: 'strategies'
  referencedColumns: ['id']
}]

type StrategySnapshotRow = {
  snapshot_ts: string
  strategy_id: number
  total: number | null
  last_order_placed_at: string | null
  last_trade_filled_at: string | null
}

type HistoryArgs = { p_since: string, p_until: string, p_step: string }

/** What the dashboard uses of the database, which portfolio-tracker sets up. */
export type Database = {
  public: {
    Tables: {
      accounts: Table<AccountRef>
      account_transfers: Table<AccountTransfer, [], NewAccountTransferInput>
      account_snapshots: Table<AccountRef & { snapshot_ts: string, total: number | null }>
      account_snapshot_assets: Table<AccountSnapshotAsset>
      account_volumes: Table<AccountVolume>
      funding_rates: Table<FundingRate & { exchange: string }>
      strategies: Table<Strategy>
      strategy_accounts: Table<
        AccountRef & { strategy_id: number, removed_at: string | null },
        OfStrategy<'strategy_accounts_strategy_id_fkey'>
      >
      strategy_instances: Table<
        StrategyInstance & { strategy_id: number },
        OfStrategy<'strategy_instances_strategy_id_fkey'>
      >
      strategy_snapshots: Table<StrategySnapshotRow, OfStrategy<'strategy_snapshots_strategy_id_fkey'>>
    }
    Views: {
      account_flows: Table<AccountRef & AccountTransfer & StrategyTransfer>
      strategy_flows: Table<StrategyTransfer & { strategy_id: number }>
    }
    Functions: {
      account_history: {
        Args: HistoryArgs & Record<`p_${keyof AccountRef}`, string>
        Returns: StrategyPoint[]
      }
      account_statements: {
        Args: { p_since: string, p_period: string, p_until?: string }
        Returns: StatementPeriod[]
      }
      distinct_funding_exchanges: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      distinct_funding_symbols: {
        Args: { p_exchange: string }
        Returns: string[]
      }
      portfolio_daily: {
        Args: { p_since: string }
        Returns: PortfolioDay[]
      }
      save_strategy: {
        Args: {
          p_id: number | null
          p_strategy_name: string
          p_tags: string[]
          p_active: boolean
          p_accounts: AccountRef[]
          p_instances: Omit<StrategyInstance, 'id'>[]
        }
        Returns: undefined
      }
      strategy_history: {
        Args: HistoryArgs & { p_strategy_ids: number[] }
        Returns: { strategy_id: number, points: StrategyPoint[] }[]
      }
    }
  }
}

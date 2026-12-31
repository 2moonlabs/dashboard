import { z } from 'zod'
import {
  TRANSFER_TYPES,
  accountRefKey,
  compareAccounts,
  type Account,
  type AccountBalance,
  type AccountRef,
  type AccountSnapshotAsset,
  type AccountTransfer,
  type LatestAccountBalances,
  type NewAccountTransferInput
} from '~/types/accounts'

export const AccountRefSchema = z.object({
  connector: z.string().min(1),
  account_user: z.string().min(1),
  account_name: z.string().min(1),
  account_type: z.string().min(1)
})

const AccountRefRowsSchema = z.array(AccountRefSchema)

export const AccountTransferSchema = z.object({
  id: z.number(),
  ts: z.string().min(1),
  transfer_type: z.enum(TRANSFER_TYPES),
  from_connector: z.string().nullable(),
  from_account_user: z.string().nullable(),
  from_account_name: z.string().nullable(),
  from_account_type: z.string().nullable(),
  to_connector: z.string().nullable(),
  to_account_user: z.string().nullable(),
  to_account_name: z.string().nullable(),
  to_account_type: z.string().nullable(),
  asset: z.string().min(1),
  amount: z.number(),
  note: z.string()
})

const AccountTransferRowsSchema = z.array(AccountTransferSchema)

const LatestSnapshotRowSchema = z.object({
  snapshot_ts: z.string().min(1)
})

const AccountSnapshotRowSchema = AccountRefSchema.extend({
  snapshot_ts: z.string().min(1),
  total: z.number().nullable()
})

const AccountSnapshotRowsSchema = z.array(AccountSnapshotRowSchema)

const AccountSnapshotAssetRowSchema = AccountRefSchema.extend({
  snapshot_ts: z.string().min(1),
  asset: z.string().min(1),
  balance: z.number(),
  quote: z.number(),
  value: z.number()
})

const AccountSnapshotAssetRowsSchema = z.array(AccountSnapshotAssetRowSchema)

const NewAccountTransferSchema = z.object({
  ts: z.string().datetime(),
  transfer_type: z.enum(TRANSFER_TYPES),
  from_connector: z.string().nullable(),
  from_account_user: z.string().nullable(),
  from_account_name: z.string().nullable(),
  from_account_type: z.string().nullable(),
  to_connector: z.string().nullable(),
  to_account_user: z.string().nullable(),
  to_account_name: z.string().nullable(),
  to_account_type: z.string().nullable(),
  asset: z.string().min(1),
  amount: z.number().positive(),
  note: z.string()
})

export function useAccounts() {
  const supabase = useSupabaseClient()

  return useAsyncData<Account[]>(
    'accounts',
    async () => {
      const { data, error } = await supabase
        .from('accounts')
        .select('connector, account_user, account_name, account_type')

      if (error) throw error

      return AccountRefRowsSchema.parse(data ?? []).sort(compareAccounts)
    },
    { default: () => [] }
  )
}

function compareSnapshotAssets(a: AccountSnapshotAsset, b: AccountSnapshotAsset) {
  return b.value - a.value || a.asset.localeCompare(b.asset)
}

/** Loads what the accounts held at a snapshot, or only the given one. */
export function useFetchSnapshotAssets() {
  const supabase = useSupabaseClient()

  return (snapshot_ts: string, account?: AccountRef) => fetchAllRows(AccountSnapshotAssetRowsSchema, (from, to) => supabase
    .from('account_snapshot_assets')
    .select('snapshot_ts, connector, account_user, account_name, account_type, asset, balance, quote, value')
    .match({ ...account, snapshot_ts })
    .order('connector')
    .order('account_user')
    .order('account_name')
    .order('account_type')
    .order('asset')
    .range(from, to))
}

export function useLatestAccountBalances(key = 'account-balances-latest') {
  const supabase = useSupabaseClient()
  const fetchAssets = useFetchSnapshotAssets()

  return useAsyncData<LatestAccountBalances>(
    key,
    async () => {
      const [
        { data: accountData, error: accountError },
        { data: latestData, error: latestError },
        { data: activeData, error: activeError }
      ] = await Promise.all([
        supabase
          .from('accounts')
          .select('connector, account_user, account_name, account_type'),
        supabase
          .from('account_snapshots')
          .select('snapshot_ts')
          .order('snapshot_ts', { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase
          .from('strategy_accounts')
          .select('connector, account_user, account_name, account_type, strategies!inner(active)')
          .eq('strategies.active', true)
          .is('removed_at', null)
      ])

      if (accountError) throw accountError
      if (latestError) throw latestError
      if (activeError) throw activeError

      const accounts = AccountRefRowsSchema.parse(accountData ?? []).sort(compareAccounts)
      const activeAccountKeys = new Set(AccountRefRowsSchema.parse(activeData ?? []).map(accountRefKey))
      const latestSnapshot = LatestSnapshotRowSchema.nullable().parse(latestData)
      if (!latestSnapshot) {
        return {
          snapshotTs: null,
          balances: accounts.map(account => ({
            ...account,
            snapshot_ts: null,
            total: null,
            assets: [],
            hasActiveStrategy: activeAccountKeys.has(accountRefKey(account))
          }))
        }
      }

      const [{ data: snapshotData, error: snapshotError }, assets] = await Promise.all([
        supabase
          .from('account_snapshots')
          .select('snapshot_ts, connector, account_user, account_name, account_type, total')
          .eq('snapshot_ts', latestSnapshot.snapshot_ts),
        fetchAssets(latestSnapshot.snapshot_ts)
      ])

      if (snapshotError) throw snapshotError

      const snapshots = AccountSnapshotRowsSchema.parse(snapshotData ?? []).sort(compareAccounts)
      const snapshotsByAccount = new Map(snapshots.map(snapshot => [accountRefKey(snapshot), snapshot]))
      const assetsByAccount = new Map<string, AccountSnapshotAsset[]>()

      for (const asset of assets) {
        const key = accountRefKey(asset)
        const rows = assetsByAccount.get(key) ?? []
        rows.push(asset)
        assetsByAccount.set(key, rows)
      }

      for (const rows of assetsByAccount.values()) {
        rows.sort(compareSnapshotAssets)
      }

      const balances: AccountBalance[] = accounts.map((account) => {
        const key = accountRefKey(account)
        const snapshot = snapshotsByAccount.get(key)

        return {
          ...account,
          snapshot_ts: snapshot?.snapshot_ts ?? null,
          total: snapshot?.total ?? null,
          assets: assetsByAccount.get(key) ?? [],
          hasActiveStrategy: activeAccountKeys.has(key)
        }
      })

      return {
        snapshotTs: latestSnapshot.snapshot_ts,
        balances
      }
    },
    { default: () => ({ snapshotTs: null, balances: [] }) }
  )
}

export function useRecentAccountTransfers() {
  const supabase = useSupabaseClient()

  return useAsyncData<AccountTransfer[]>(
    'account-transfers-recent',
    async () => {
      const { data, error } = await supabase
        .from('account_transfers')
        .select('id, ts, transfer_type, from_connector, from_account_user, from_account_name, from_account_type, to_connector, to_account_user, to_account_name, to_account_type, asset, amount, note')
        .order('id', { ascending: false })
        .limit(100)

      if (error) throw error

      return AccountTransferRowsSchema.parse(data ?? [])
    },
    { default: () => [] }
  )
}

export function useInsertAccountTransfer() {
  const supabase = useSupabaseClient()

  return async (input: NewAccountTransferInput) => {
    const payload = NewAccountTransferSchema.parse(input)
    const { error } = await supabase
      .from('account_transfers')
      .insert(payload)

    if (error) throw error
  }
}

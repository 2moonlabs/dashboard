export const TRANSFER_TYPES = ['deposit', 'withdraw', 'internal_transfer'] as const

export type TransferType = typeof TRANSFER_TYPES[number]

export interface AccountRef {
  connector: string
  account_user: string
  account_name: string
  account_type: string
}

export type Account = AccountRef

export interface AccountSnapshotAsset extends AccountRef {
  snapshot_ts: string
  asset: string
  balance: number
  quote: number
  value: number
}

export interface AccountBalance extends Account {
  snapshot_ts: string | null
  total: number | null
  assets: AccountSnapshotAsset[]
  hasActiveStrategy: boolean
}

export interface LatestAccountBalances {
  snapshotTs: string | null
  balances: AccountBalance[]
}

export interface AccountTransfer {
  id: number
  ts: string
  transfer_type: TransferType
  from_connector: string | null
  from_account_user: string | null
  from_account_name: string | null
  from_account_type: string | null
  to_connector: string | null
  to_account_user: string | null
  to_account_name: string | null
  to_account_type: string | null
  asset: string
  amount: number
  note: string
}

export interface AccountVolume {
  connector: string
  account_user: string
  account_name: string
  snapshot_ts: string
  spot_volume_30d: number | null
  spot_maker_fee: number | null
  spot_taker_fee: number | null
  spot_tier_volume: number | null
  spot_next_tier_volume: number | null
  futures_volume_30d: number | null
  futures_maker_fee: number | null
  futures_taker_fee: number | null
  futures_tier_volume: number | null
  futures_next_tier_volume: number | null
}

export interface AccountVolumeHistoryPoint {
  snapshot_ts: string
  spot_volume_30d: number | null
  futures_volume_30d: number | null
}

export type AccountVolumeRangeDays = 30 | 60 | 90

export interface NewAccountTransferInput {
  ts: string
  transfer_type: TransferType
  from_connector: string | null
  from_account_user: string | null
  from_account_name: string | null
  from_account_type: string | null
  to_connector: string | null
  to_account_user: string | null
  to_account_name: string | null
  to_account_type: string | null
  asset: string
  amount: number
  note: string
}

export const TRANSFER_TYPE_OPTIONS: { label: string, value: TransferType }[] = [
  { label: 'Deposit', value: 'deposit' },
  { label: 'Withdraw', value: 'withdraw' },
  { label: 'Internal transfer', value: 'internal_transfer' }
]

export function compareAccounts(a: Account, b: Account) {
  return a.connector.localeCompare(b.connector)
    || a.account_user.localeCompare(b.account_user)
    || a.account_name.localeCompare(b.account_name)
    || a.account_type.localeCompare(b.account_type)
}

export function compareAccountVolumes(a: AccountVolume, b: AccountVolume) {
  return a.connector.localeCompare(b.connector)
    || a.account_user.localeCompare(b.account_user)
    || a.account_name.localeCompare(b.account_name)
}

/** The selection on a page that lists accounts, where an empty one is no filter. */
export interface AccountFilter {
  connectors: string[]
  users: string[]
  types: string[]
}

export function noAccountFilter(): AccountFilter {
  return { connectors: [], users: [], types: [] }
}

export function matchesAccountFilter({ connectors, users, types }: AccountFilter, account: AccountRef) {
  return matchesFilter(connectors, account.connector)
    && matchesFilter(users, account.account_user)
    && matchesFilter(types, account.account_type)
}

/** Accounts the latest run could not read. */
export function missingAccounts<T extends Pick<AccountBalance, 'snapshot_ts' | 'total'>>(balances: T[]) {
  return balances.filter(account => account.snapshot_ts && account.total === null)
}

export function accountRefKey(ref: AccountRef) {
  return JSON.stringify([ref.connector, ref.account_user, ref.account_name, ref.account_type])
}

export function accountRefLabel(ref: AccountRef) {
  return `${ref.connector} / ${ref.account_user} / ${ref.account_name} / ${ref.account_type}`
}

/** The colour of an exchange name, from main.css. */
export function connectorStyle(connector: string) {
  return { color: `var(--color-exchange-${connector}, inherit)` }
}

export function accountPath(ref: AccountRef) {
  const { connector, account_user, account_name, account_type } = ref
  return `/accounts/${encodeURIComponent([connector, account_user, account_name, account_type].join('-'))}`
}

export function accountVolumeLabel(ref: Pick<AccountVolume, 'connector' | 'account_user'>) {
  return `${ref.connector} / ${ref.account_user}`
}

export function accountVolumePath(ref: Pick<AccountVolume, 'connector' | 'account_user'>) {
  return `/volumes/${encodeURIComponent(ref.connector)}-${encodeURIComponent(ref.account_user)}`
}

/** The account on one side of a transfer, or null when that side is external. */
export function transferSideAccount(transfer: AccountTransfer, side: 'from' | 'to'): AccountRef | null {
  const connector = transfer[`${side}_connector`]
  const account_user = transfer[`${side}_account_user`]
  const account_name = transfer[`${side}_account_name`]
  const account_type = transfer[`${side}_account_type`]

  return connector && account_user && account_name && account_type
    ? { connector, account_user, account_name, account_type }
    : null
}

export function transferAccountKey(transfer: AccountTransfer, side: 'from' | 'to') {
  const account = transferSideAccount(transfer, side)
  return account && accountRefKey(account)
}

export function uniqueSortedConnectors(connectors: string[]) {
  return [...new Set(connectors)].sort()
}

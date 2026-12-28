<script setup lang="ts">
import { accountPath, accountRefKey, accountRefLabel, transferAccountKey, type AccountTransfer } from '~/types/accounts'
import { historyCurve, strategyPeriods, type StrategyTransfer } from '~/types/strategies'

// Kept mounted when another account is picked, as the strategy page is.
definePageMeta({
  key: 'account'
})

const route = useRoute()
const path = computed({
  get: () => route.path,
  set: path => navigateTo({ path, query: route.query })
})
const period = usePeriodQuery()

const {
  data: accounts,
  status: accountsStatus,
  error: accountsError,
  refresh: refreshAccounts
} = await useAccounts()
const account = computed(() => accounts.value.find(account => accountPath(account) === path.value))
const accountOptions = computed(() => accounts.value.map(account => ({
  label: accountRefLabel(account),
  value: accountPath(account)
})))
const {
  data: history,
  status: historyStatus,
  error: historyError
} = await useAccountHistory(account, period)

const loading = computed(() => accountsStatus.value === 'pending' || historyStatus.value === 'pending')
const fetchError = computed(() => accountsError.value || historyError.value)
const latest = computed(() => history.value?.points.at(-1)?.snapshot_ts)

// All from the loaded history, so that the figures, the chart and the table change together.
const funds = computed(() => {
  if (!history.value?.points.length) return null

  const { account, points, transfers, assets } = history.value
  // By its side, as a coin without a price has no value.
  const isInflow = (transfer: AccountTransfer) => transferAccountKey(transfer, 'to') === accountRefKey(account)

  return {
    curve: historyCurve(history.value),
    // Small balances are left out, as on the accounts page by default.
    balance: { ...account, ...points.at(-1)!, assets: assets.filter(({ value }) => Math.abs(value) >= 1) },
    // The newest one first, as on the transfers page.
    transfers: transfers.toReversed(),
    cards: [
      flowCard('Inflow', transfers.filter(isInflow)),
      flowCard('Outflow', transfers.filter(transfer => !isInflow(transfer))),
      flowCard('Netflow', transfers),
      {
        label: 'NAV',
        value: signedCents(points.at(-1)!.total).text,
        valueClass: 'text-highlighted',
        note: `Opened at ${signedCents(points[0]!.total).text}`
      }
    ]
  }
})

function flowCard(label: string, transfers: StrategyTransfer[]) {
  const flow = signedCents(transfers.reduce<number | null>(
    (sum, { value }) => sum === null || value === null ? null : sum + value,
    0
  ))
  return {
    label,
    value: withPlus(flow),
    valueClass: flow.sign ? 'text-highlighted' : 'text-muted',
    note: transfers.length ? `${transfers.length} transfer${transfers.length > 1 ? 's' : ''}` : 'No transfers'
  }
}
</script>

<template>
  <AppPage
    title="Accounts"
    :description="latest ? `Snapshot ${utcTime(latest)} UTC` : 'No snapshot'"
  >
    <template #actions>
      <AppRefreshButton
        :loading="loading"
        @refresh="refreshAccounts()"
      />
    </template>

    <template #toolbar>
      <USelectMenu
        v-model="path"
        :items="accountOptions"
        value-key="value"
        :aria-label="account ? accountRefLabel(account) : 'Account'"
        size="sm"
        class="w-full sm:w-64"
      />
      <USelect
        v-model="period"
        :items="strategyPeriods"
        value-key="value"
        aria-label="Period"
        size="sm"
        class="w-full sm:w-36"
      />
    </template>

    <template #default>
      <!-- Until the history is there, the figures are still those of the account or period before. -->
      <div
        class="space-y-4 transition-opacity"
        :class="{ 'opacity-50 delay-200': historyStatus === 'pending' }"
      >
        <UAlert
          v-if="fetchError"
          color="error"
          variant="soft"
          icon="i-lucide-triangle-alert"
          title="Failed to load account"
          :description="String((fetchError as Error)?.message ?? fetchError)"
        />

        <template v-if="funds">
          <StatCards :cards="funds.cards" />
          <PortfolioNavChart v-if="funds.curve.length > 1" :days="funds.curve" account />
          <AssetAllocation v-if="funds.balance.assets.length" :balances="[funds.balance]" account />
          <TransfersTable v-if="funds.transfers.length" :data="funds.transfers" account />
        </template>
        <UCard v-else-if="history">
          <p class="py-10 text-center text-sm text-muted">
            No data for this period.
          </p>
        </UCard>
      </div>
    </template>
  </AppPage>
</template>

<script setup lang="ts">
import { missingAccounts, uniqueSortedConnectors, type AccountBalance } from '~/types/accounts'

const props = defineProps<{
  balances: Omit<AccountBalance, 'hasActiveStrategy'>[]
  // For the page of one account: every asset has its own row, and the amounts need cents.
  account?: boolean
}>()

// As used by sigmabot: dollars, coins pegged to other currencies, and those currencies.
const stableCoins = new Set([
  'USD', 'USDC', 'USDT', 'USDS', 'USD1', 'USDG', 'USDE', 'USDP', 'USDD', 'USDQ', 'USDR', 'DAI', 'RLUSD', 'PYUSD', 'FIDD', 'AUSD', 'SOFID',
  'EURC', 'EUROP', 'EURR', 'TGBP', 'AUDD', 'XSGD',
  'EUR', 'GBP', 'CAD', 'AUD', 'CHF', 'JPY', 'SGD', 'PLN', 'MXN', 'ZAR', 'BRL', 'CZK'
])

const maxAssets = props.account ? Infinity : 10
const signedValue = props.account ? signedCents : signedAmount
const selectedConnectors = ref<string[]>([])
const includeStableCoins = ref(props.account)
const showAll = ref(false)
const connectorOptions = computed(() => uniqueSortedConnectors(props.balances.map(account => account.connector)))

const accounts = computed(() => props.balances.filter(account => matchesFilter(selectedConnectors.value, account.connector)))

// NAV counts them at their last known total, but there are no assets to show.
const missing = computed(() => missingAccounts(accounts.value).length)

// The largest assets, then the rest as one row that opens to list them too.
const rows = computed(() => {
  const values = new Map<string, number>()

  for (const account of accounts.value) {
    for (const { asset, value } of account.assets) values.set(asset, (values.get(asset) ?? 0) + value)
  }

  // Shares are of all assets, also while the stable coins are hidden.
  const total = [...values.values()].reduce((sum, value) => sum + value, 0)
  const assets = [...values]
    .filter(([asset]) => includeStableCoins.value || !stableCoins.has(asset))
    .sort(([, a], [, b]) => b - a)
  const rest = assets.splice(maxAssets)
  if (rest.length) assets.push([`Other (${rest.length})`, rest.reduce((sum, [, value]) => sum + value, 0)])

  const largest = Math.max(...assets.map(([, value]) => value))

  return [...assets, ...(showAll.value ? rest : [])].map(([asset, value]) => ({
    asset,
    value,
    // A loss can take an asset below zero, and the total with it.
    share: total > 0 ? value / total : null,
    width: value > 0 ? `${value / largest * 100}%` : '0'
  }))
})
</script>

<template>
  <UCard :ui="{ header: 'p-4!', body: 'p-4!' }">
    <template #header>
      <div class="flex flex-wrap items-center gap-x-4 gap-y-3">
        <p class="mr-auto text-sm font-medium text-highlighted">
          Allocation
          <span
            v-if="missing"
            class="ml-2 font-normal text-stale"
          >Missing account data: {{ missing }}</span>
        </p>
        <template v-if="!account">
          <UCheckbox
            v-model="includeStableCoins"
            label="Include stable coins"
            size="sm"
            class="items-center"
          />
          <AppFilterSelect
            v-model="selectedConnectors"
            :items="connectorOptions"
            placeholder="All connectors"
            class="w-full sm:w-36"
          />
        </template>
      </div>
    </template>

    <p v-if="!rows.length" class="py-10 text-center text-sm text-muted">
      No assets to show.
    </p>
    <ul v-else class="space-y-2.5 text-xs tabular-nums">
      <li
        v-for="(row, i) in rows"
        :key="row.asset"
        class="relative grid grid-cols-[5.5rem_minmax(0,1fr)_4rem_5rem] items-center gap-3"
      >
        <AppRowToggle v-if="i === maxAssets" v-model="showAll">
          {{ row.asset }}
        </AppRowToggle>
        <span
          v-else
          class="text-highlighted"
          :class="{ 'pl-3': i > maxAssets }"
        >{{ row.asset }}</span>
        <span
          class="h-2 rounded bg-info"
          :style="{ width: row.width }"
        />
        <span class="text-right text-highlighted">{{ signedReturn(row.share, '%').text }}</span>
        <span class="text-right text-muted">{{ signedValue(row.value).text }}</span>
      </li>
    </ul>
  </UCard>
</template>

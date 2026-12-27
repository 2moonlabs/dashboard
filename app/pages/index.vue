<script setup lang="ts">
import { periodPnl } from '~/types/portfolio'
import type { ReturnUnit } from '~/utils/number'

// With keys of their own: Nuxt does not load data again that the previous page shares, so
// it could be from an earlier run than the days.
const sources = await Promise.all([
  usePortfolioDays(),
  useLatestAccountBalances('overview-accounts'),
  useStrategies('overview-strategies')
])

const [{ data: days }, { data: accounts }, { data: allStrategies }] = sources
const strategies = computed(() => allStrategies.value.filter(({ active }) => active))
const loading = computed(() => sources.some(({ status }) => status.value === 'pending'))
const fetchError = computed(() => sources.map(({ error }) => error.value).find(Boolean))

function pnlCard(label: string, period: string, unit: ReturnUnit) {
  const pnl = periodPnl(days.value, period)
  const amount = signedAmount(pnl?.value)
  const detail = signedReturn(pnl?.ratio, unit)
  const since = days.value.find(({ day }) => day.startsWith(period))?.day

  return { label, value: withPlus(amount), valueClass: signClass(amount.sign), detail, note: `Since ${since}` }
}

const cards = computed(() => {
  const today = days.value.at(-1)
  if (!today) return []

  const snapshot = `Snapshot ${new Date(today.snapshot_ts).toISOString().slice(0, 19).replace('T', ' ')} UTC`

  return [
    pnlCard('Today', today.day, 'bp'),
    pnlCard('This month', today.day.slice(0, 7), '%'),
    pnlCard('This year', today.day.slice(0, 4), '%'),
    { label: 'NAV', value: signedAmount(today.nav).text, valueClass: 'text-highlighted', note: snapshot }
  ]
})

async function refreshPageData() {
  await Promise.all(sources.map(({ refresh }) => refresh()))
}
</script>

<template>
  <AppPage title="Overview">
    <template #actions>
      <AppRefreshButton
        :loading="loading"
        @refresh="refreshPageData"
      />
    </template>

    <template #default>
      <div class="space-y-4">
        <UAlert
          v-if="fetchError"
          color="error"
          variant="soft"
          icon="i-lucide-triangle-alert"
          title="Failed to load overview"
          :description="String((fetchError as Error)?.message ?? fetchError)"
        />

        <template v-if="days.length">
          <StatCards :cards="cards" />

          <OverviewAlerts :accounts="accounts" :strategies="strategies" />

          <PortfolioNavChart :days="days" />
          <PeriodPnlChart :days="days" />
          <StrategyContribution
            v-if="strategies.length"
            :days="days"
            :strategies="strategies"
          />
        </template>

        <AssetAllocation
          v-if="accounts.balances.length"
          :balances="accounts.balances"
        />
      </div>
    </template>
  </AppPage>
</template>

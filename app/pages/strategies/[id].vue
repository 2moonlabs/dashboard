<script setup lang="ts">
import { accountRefLabel } from '~/types/accounts'
import { compoundedReturn, maxDrawdown, sharpeRatio } from '~/types/portfolio'
import { pnlBetween, strategyDays, strategyPeriods, type StrategyPeriod } from '~/types/strategies'
import type { ReturnUnit } from '~/utils/number'

// As on the volume history page, a fixed key keeps this one mounted when another strategy is
// picked: remounting tears it down under the still-closing dropdown on touch devices.
definePageMeta({
  key: 'strategy'
})

const DAY = 24 * 60 * 60 * 1000
const stepLabels: Record<string, string> = { '10 minutes': '10-minute', '1 hour': 'hourly', '24 hours': 'daily' }

const route = useRoute()
const strategyId = computed({
  get: () => Number(route.params.id),
  set: id => navigateTo({ path: `/strategies/${id}`, query: route.query })
})
const period = computed<StrategyPeriod>({
  get: () => strategyPeriods.find(({ value }) => value === route.query.period)?.value ?? 'this_month',
  set: value => navigateTo({ query: { period: value } }, { replace: true })
})

const {
  data: strategies,
  status: strategiesStatus,
  error: strategiesError,
  refresh: refreshStrategies
} = await useStrategies('strategy')
const strategy = computed(() => strategies.value.find(({ id }) => id === strategyId.value))
const strategyName = computed(() => strategy.value?.strategy_name ?? 'Strategy')
// A stopped strategy has no snapshot, and so nothing to show here.
const strategyOptions = computed(() => strategies.value
  .filter(({ snapshot }) => snapshot)
  .map(({ id, strategy_name }) => ({ id, strategy_name, label: `${strategy_name} #${id}` }))
)
const {
  data: history,
  status: historyStatus,
  error: historyError
} = await useStrategyHistory(strategy, period)

const loading = computed(() => strategiesStatus.value === 'pending' || historyStatus.value === 'pending')
const fetchError = computed(() => strategiesError.value || historyError.value)

const utcTime = (snapshotTs: string) => new Date(snapshotTs).toISOString().slice(0, 19).replace('T', ' ')

const summary = computed(() => {
  const latest = history.value?.closes.at(-1)
  const accounts = new Set(strategy.value?.accounts.map(accountRefLabel))
  return [...accounts, latest ? `Snapshot ${utcTime(latest.snapshot_ts)} UTC` : 'No snapshot'].join(' · ')
})

// All from the loaded history, so that the figures and charts change together.
const metrics = computed(() => {
  if (!history.value?.closes.length) return null

  const { closes, transfers, period, step } = history.value
  const days = strategyDays(closes, transfers)
  const points = step === '24 hours' ? days : strategyDays(closes, transfers, ts => utcTime(ts).slice(0, 16))
  // Whole ones only: the running day, or one after a pause, is no daily return. The run at midnight has 5 minutes.
  const wholeDays = days.filter(({ since_ts, snapshot_ts }) =>
    Math.abs(Date.parse(snapshot_ts) - Date.parse(since_ts) - DAY) < 5 * 60 * 1000
  )

  const pnl = pnlBetween(closes[0]!, closes.at(-1)!, transfers)
  const ratio = compoundedReturn(days)
  const age = (Date.parse(closes.at(-1)!.snapshot_ts) - Date.parse(closes[0]!.snapshot_ts)) / DAY
  // Hours compounded over a year say nothing. A loss above the capital has no root.
  const annualized = ratio !== null && ratio >= -1 && age >= 1 ? (1 + ratio) ** (365 / age) - 1 : null
  const sharpe = sharpeRatio(wholeDays)
  const unit = period === 'today' ? 'bp' : '%'

  return {
    days,
    points,
    cards: [
      {
        ...returnCard('Annualized', annualized, '%', age >= 1 ? `From ${age.toFixed(1)} days` : 'Needs a whole day'),
        // A few good days compounded over a year can run to dozens of digits.
        ...(Number(annualized) > 10000 && { value: '> 1,000,000 %' })
      },
      {
        ...returnCard('Total return', ratio, unit, `Since ${utcTime(closes[0]!.snapshot_ts).slice(0, 10)}`),
        detail: signedCents(pnl?.value)
      },
      {
        label: 'Sharpe',
        value: sharpe?.toFixed(2) ?? '-',
        valueClass: sharpe === null ? 'text-muted' : 'text-highlighted',
        note: wholeDays.length > 1 ? `From ${wholeDays.length} daily returns` : 'Needs 2 whole days'
      },
      returnCard('Max drawdown', maxDrawdown(points), unit, `From ${stepLabels[step]} values`)
    ]
  }
})

function returnCard(label: string, ratio: number | null, unit: ReturnUnit, note: string) {
  const figure = signedReturn(ratio, unit)
  return { label, value: withPlus(figure), valueClass: signClass(figure.sign), note }
}
</script>

<template>
  <AppPage title="Strategies" :description="summary">
    <template #actions>
      <AppRefreshButton
        :loading="loading"
        @refresh="refreshStrategies()"
      />
    </template>

    <template #toolbar>
      <USelectMenu
        v-model="strategyId"
        :items="strategyOptions"
        value-key="id"
        :aria-label="`${strategyName} #${strategyId}`"
        size="sm"
        class="w-full sm:w-56"
      >
        <template #default>
          <span class="truncate">
            {{ strategyName }} <span class="font-mono text-[10px] tabular-nums text-muted">#{{ strategyId }}</span>
          </span>
        </template>
        <template #item-label="{ item }">
          {{ item.strategy_name }} <span class="font-mono text-[10px] tabular-nums text-muted">#{{ item.id }}</span>
        </template>
      </USelectMenu>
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
      <!-- Until the history is there, the figures are still those of the strategy or period before. -->
      <div
        class="space-y-4 transition-opacity"
        :class="{ 'opacity-50 delay-200': historyStatus === 'pending' }"
      >
        <UAlert
          v-if="fetchError"
          color="error"
          variant="soft"
          icon="i-lucide-triangle-alert"
          title="Failed to load strategy"
          :description="String((fetchError as Error)?.message ?? fetchError)"
        />

        <template v-if="metrics">
          <StatCards :cards="metrics.cards" />
          <PortfolioNavChart :days="metrics.points" strategy />
          <PeriodPnlChart v-if="metrics.days.length > 1" :days="metrics.days" strategy />
        </template>
      </div>
    </template>
  </AppPage>
</template>

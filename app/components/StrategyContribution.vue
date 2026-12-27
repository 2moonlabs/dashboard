<script setup lang="ts">
import { periodPnl, type PortfolioDay } from '~/types/portfolio'
import type { StrategyWithAccounts } from '~/types/strategies'

const props = defineProps<{
  days: PortfolioDay[]
  strategies: StrategyWithAccounts[]
}>()

type Period = 'today' | 'this_week' | 'this_month' | 'this_year' | 'all_time'
type Row = { name: string, id: number | null, value: number | null }

const maxRows = 10
const showAll = ref(false)
const period = ref<Period>('this_month')
const periods: { label: string, value: Period, start: (latest: Date) => Date }[] = [
  { label: 'Today', value: 'today', start: utcStartOfDay },
  { label: 'This week', value: 'this_week', start: utcStartOfWeek },
  { label: 'This month', value: 'this_month', start: utcStartOfMonth },
  { label: 'This year', value: 'this_year', start: utcStartOfYear },
  { label: 'All time', value: 'all_time', start: () => new Date(0) }
]

// All accounts, over the same days as the strategies: up to the latest snapshot.
const total = computed(() => {
  const { snapshot_ts } = props.days.at(-1)!
  // A run stores its accounts just before its strategies, and two different runs do not add up.
  if (props.strategies.some(({ snapshot }) => snapshot && snapshot.snapshot_ts !== snapshot_ts)) return null

  const { start } = periods.find(({ value }) => value === period.value)!
  const since = start(new Date(snapshot_ts)).toISOString().slice(0, 10)

  return periodPnl(props.days.filter(({ day }) => day >= since))?.value ?? null
})

// The largest gains and losses side by side, then the rest as one row that opens to list it too.
const lists = computed(() => {
  const strategies: Row[] = props.strategies
    .map(({ id, strategy_name, snapshot }) => ({ name: strategy_name, id, value: snapshot?.[period.value]?.value ?? null }))
    .sort((a, b) => Math.abs(b.value ?? 0) - Math.abs(a.value ?? 0))

  // Unknown when one of the rows is.
  const totalWithout = (rows: Row[]) => rows.reduce<number | null>((left, { value }) =>
    left === null || value === null ? null : left - value, total.value)

  const gains = strategies.filter(({ value }) => value! > 0)
  const losses = strategies.filter(({ value }) => value! < 0)
  const rest: Row[] = [
    ...gains.splice(maxRows),
    ...losses.splice(maxRows),
    ...strategies.filter(({ value }) => !value),
    // Accounts without an active strategy, and the time before the strategies were recorded.
    { name: 'Idle', id: null, value: totalWithout(strategies) }
  ]
  const other: Row = { name: `Other (${rest.length})`, id: null, value: totalWithout([...gains, ...losses]) }

  const largest = Math.max(...[...gains, ...losses, ...rest, other].map(({ value }) => Math.abs(value ?? 0)))
  const withBars = (rows: Row[]) => rows.map(row => ({
    ...row,
    amount: signedAmount(row.value),
    width: row.value ? `${Math.abs(row.value) / largest * 100}%` : '0'
  }))

  return {
    gains: withBars(gains),
    losses: withBars(losses),
    other: withBars([other]),
    ...(showAll.value && { rest: withBars(rest) })
  }
})
</script>

<template>
  <UCard :ui="{ header: 'p-4!', body: 'p-4!' }">
    <template #header>
      <div class="flex flex-wrap items-center justify-between gap-3">
        <p class="text-sm font-medium text-highlighted">
          PnL by strategy
        </p>
        <div class="flex items-center gap-4">
          <p class="text-sm tabular-nums">
            <span class="text-muted">Total: </span>
            <span
              class="font-medium"
              :class="signClass(signedAmount(total).sign)"
            >{{ withPlus(signedAmount(total)) }}</span>
          </p>
          <USelect
            v-model="period"
            :items="periods"
            value-key="value"
            aria-label="PnL by strategy period"
            size="sm"
            class="w-28"
          />
        </div>
      </div>
    </template>

    <div class="grid gap-x-12 text-xs tabular-nums lg:grid-cols-2">
      <ul
        v-for="(rows, list) in lists"
        :key="list"
        :class="{ 'gap-x-12 lg:col-span-2 lg:columns-2': list === 'rest' }"
      >
        <li
          v-for="{ name, id, amount, width } in rows"
          :key="id ?? name"
          class="relative grid break-inside-avoid grid-cols-[11.5rem_minmax(0,1fr)_4rem] items-center gap-3 py-[5px]"
        >
          <AppRowToggle v-if="list === 'other'" v-model="showAll">
            {{ name }}
          </AppRowToggle>
          <span
            v-else
            class="truncate text-highlighted"
            :class="{ 'pl-3': list === 'rest' }"
          >
            {{ name }} <span v-if="id" class="text-muted">#{{ id }}</span>
          </span>
          <span
            class="h-2 rounded"
            :class="amount.sign < 0 ? 'bg-pnl-down' : 'bg-pnl-up'"
            :style="{ width }"
          />
          <span
            class="text-right"
            :class="signClass(amount.sign)"
          >{{ withPlus(amount) }}</span>
        </li>
      </ul>
    </div>
  </UCard>
</template>

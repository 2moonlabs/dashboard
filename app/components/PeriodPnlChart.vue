<script setup lang="ts">
import { VisAxis, VisCrosshair, VisStackedBar, VisTooltip, VisXYContainer } from '@unovis/vue'
import { chartRanges, dayTick, periodPnl, type PortfolioDay } from '~/types/portfolio'

const props = defineProps<{
  days: PortfolioDay[]
  // For the page of one strategy, which picks the period itself. Its amounts need cents.
  strategy?: boolean
}>()
const rangeDays = ref(props.strategy ? Infinity : 180)
const signedValue = props.strategy ? signedCents : signedAmount

type ChartMode = 'daily' | 'monthly'
// `day` is a date, or a YYYY-MM month. `share` is how much of it has data: less than 1
// for the running one, and for the month in which the data begins.
type Bar = { day: string, since?: string, pnl: ReturnType<typeof periodPnl>, share: number }

const chartMode = ref<ChartMode>('daily')
const chartModeOptions: { label: string, value: ChartMode }[] = [
  { label: 'Daily PnL', value: 'daily' },
  { label: 'Monthly PnL', value: 'monthly' }
]
const monthly = computed(() => chartMode.value === 'monthly')

const dayShare = ({ day }: PortfolioDay) =>
  Math.min(Math.max((Date.parse(props.days.at(-1)!.snapshot_ts) - Date.parse(day)) / (24 * 60 * 60 * 1000), 0), 1)

const bars = computed<Bar[]>(() => {
  if (!monthly.value) {
    return props.days.slice(-rangeDays.value).map(day => ({ day: day.day, since: day.since_ts, pnl: periodPnl([day]), share: dayShare(day) }))
  }

  // Calendar months: the ranges come to 3, 6, 12, 24 or all of them.
  const months = [...new Set(props.days.map(({ day }) => day.slice(0, 7)))]
  return months.slice(-Math.round(rangeDays.value / 30)).map((month) => {
    const days = props.days.filter(({ day }) => day.startsWith(month))
    const length = new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0).getDate()
    return { day: month, since: days[0]!.since_ts, pnl: periodPnl(days), share: days.reduce((sum, day) => sum + dayShare(day), 0) / length }
  })
})

// For a whole day or month: each bar counts by its share, so a new one does not pull the average down.
const average = computed(() => {
  const total = bars.value.reduce((sum, { pnl }) => sum + (pnl?.value ?? NaN), 0)
  const value = total / bars.value.reduce((sum, { share }) => sum + share, 0)
  return signedValue(Number.isFinite(value) ? value : null)
})

// Without a loss the bars stand on the axis line.
const hasLoss = computed(() => bars.value.some(({ pnl }) => (pnl?.value ?? 0) < 0))

const x = (_: Bar, i: number) => i
const y = ({ pnl }: Bar) => pnl?.value
const color = ({ pnl }: Bar) => (pnl?.value ?? 0) < 0 ? 'var(--color-pnl-down)' : 'var(--color-pnl-up)'
const xTick = (i: number) => monthly.value ? bars.value[i]?.day ?? '' : dayTick(bars.value, i)
const tooltip = ({ day, since, pnl }: Bar) => {
  const ratio = signedReturn(pnl?.ratio, monthly.value ? '%' : 'bp')
  // After an outage or a pause, a bar also holds the PnL of the time before its day or month.
  const early = since && Date.parse(day) - Date.parse(since) > 60 * 60 * 1000
  const start = early ? ` · Since ${new Date(since).toISOString().slice(0, 16).replace('T', ' ')}` : ''
  return `<div>${day}${start}</div><div>${pnlHtml(signedValue(pnl?.value))}&nbsp;&nbsp; ${pnlHtml(ratio)}</div>`
}
</script>

<template>
  <UCard :ui="{ root: 'overflow-visible', header: 'p-4!', body: 'px-0! pt-0! pb-3! max-sm:pr-3!' }">
    <template #header>
      <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <AppModeToggle v-model="chartMode" :items="chartModeOptions" />
        <div class="flex items-center justify-between gap-4">
          <p class="text-sm tabular-nums">
            <span class="text-muted">Average: </span>
            <span
              class="font-medium"
              :class="signClass(average.sign)"
            >{{ withPlus(average) }}</span>
          </p>
          <USelect
            v-if="!strategy"
            v-model="rangeDays"
            :items="chartRanges"
            value-key="value"
            aria-label="Daily and monthly PnL range"
            size="sm"
            class="w-28"
          />
        </div>
      </div>
    </template>

    <ClientOnly>
      <VisXYContainer
        :data="bars"
        :margin="{ left: 12 }"
        :padding="{ top: 24, right: 16, bottom: hasLoss ? 8 : 0, left: 16 }"
        aria-label="Daily or monthly PnL"
        class="h-72"
      >
        <VisStackedBar
          :x="x"
          :y="y"
          :color="color"
          :bar-max-width="monthly ? 48 : 24"
          :bar-padding="0.2"
        />
        <!-- A few bars alone would get unlabelled ticks between them. -->
        <VisAxis
          type="x"
          :num-ticks="bars.length < 6 ? bars.length - 1 : undefined"
          :tick-format="xTick"
          :min-max-ticks-only-when-width-is-less="400"
        />
        <VisAxis
          type="y"
          :tick-format="compactAmount"
        />
        <!-- Without the option, the outer halves of the first and last bar show no tooltip. An object, as the hyphenated name is not recognised. -->
        <VisCrosshair
          :x="x"
          :y="y"
          :color="color"
          :template="tooltip"
          v-bind="{ skipRangeCheck: true }"
        />
        <VisTooltip />
      </VisXYContainer>
      <template #fallback>
        <div class="h-72" />
      </template>
    </ClientOnly>
  </UCard>
</template>

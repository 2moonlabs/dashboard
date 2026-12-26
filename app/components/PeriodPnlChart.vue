<script setup lang="ts">
import { VisAxis, VisCrosshair, VisStackedBar, VisTooltip, VisXYContainer } from '@unovis/vue'
import { chartRanges, dayTick, periodPnl, type PortfolioDay } from '~/types/portfolio'

const props = defineProps<{
  days: PortfolioDay[]
}>()
const rangeDays = ref(180)

type ChartMode = 'daily' | 'monthly'
// `day` is a date, or a YYYY-MM month.
type Bar = { day: string, pnl: ReturnType<typeof periodPnl> }

const chartMode = ref<ChartMode>('daily')
const chartModeOptions: { label: string, value: ChartMode }[] = [
  { label: 'Daily PnL', value: 'daily' },
  { label: 'Monthly PnL', value: 'monthly' }
]
const monthly = computed(() => chartMode.value === 'monthly')

const bars = computed<Bar[]>(() => {
  if (!monthly.value) {
    return props.days.slice(-rangeDays.value).map(day => ({ day: day.day, pnl: periodPnl([day]) }))
  }

  // Calendar months: the ranges come to 3, 6, 12 and 24 of them.
  const months = [...new Set(props.days.map(({ day }) => day.slice(0, 7)))]
  return months.slice(-Math.round(rangeDays.value / 30)).map(month => ({ day: month, pnl: periodPnl(props.days, month) }))
})

// Without the running month, which would pull the average down until it ends.
const average = computed(() => {
  const averaged = monthly.value ? bars.value.slice(0, -1) : bars.value
  const value = averaged.reduce((sum, { pnl }) => sum + (pnl?.value ?? NaN), 0) / averaged.length
  return signedAmount(Number.isNaN(value) ? null : value)
})

// Without a loss the bars stand on the axis line.
const hasLoss = computed(() => bars.value.some(({ pnl }) => (pnl?.value ?? 0) < 0))

const x = (_: Bar, i: number) => i
const y = ({ pnl }: Bar) => pnl?.value
const color = ({ pnl }: Bar) => (pnl?.value ?? 0) < 0 ? 'var(--color-pnl-down)' : 'var(--color-pnl-up)'
const xTick = (i: number) => monthly.value ? bars.value[i]?.day ?? '' : dayTick(bars.value, i)
const tooltip = ({ day, pnl }: Bar) => {
  const ratio = signedReturn(pnl?.ratio, monthly.value ? '%' : 'bp')
  return `<div>${day}</div><div>${pnlHtml(signedAmount(pnl?.value))}&nbsp;&nbsp; ${pnlHtml(ratio)}</div>`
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
        aria-label="Daily or monthly PnL of all accounts"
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
          :grid-line="false"
          :min-max-ticks-only-when-width-is-less="400"
        />
        <VisAxis
          type="y"
          :tick-format="compactAmount"
          :grid-line="false"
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

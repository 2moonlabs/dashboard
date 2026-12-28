<script setup lang="ts">
import { VisAxis, VisCrosshair, VisLine, VisTooltip, VisXYContainer } from '@unovis/vue'
import { chartRanges, dayTick, maxDrawdown, periodPnl, type PortfolioDay } from '~/types/portfolio'

const props = defineProps<{
  days: PortfolioDay[]
  // For the page of one strategy, which picks the period itself. Its amounts need cents, and its
  // days start with the opening total.
  strategy?: boolean
  // The same for one account, with nothing but the NAV.
  account?: boolean
}>()
const single = props.strategy || props.account
const rangeDays = ref(single ? Infinity : 180)
const signedValue = single ? signedCents : signedAmount
const shownDays = computed(() => props.days.slice(-rangeDays.value))

type ChartMode = 'nav' | 'pnl'
type Point = { day: string, value?: number }

const chartMode = ref<ChartMode>(props.account ? 'nav' : 'pnl')
const chartModeOptions: { label: string, value: ChartMode }[] = [
  { label: 'Cumulative PnL', value: 'pnl' },
  { label: 'NAV', value: 'nav' }
]

const points = computed<Point[]>(() => shownDays.value.map(({ day, nav }, i) => ({
  day,
  value: chartMode.value === 'nav' ? nav : periodPnl(shownDays.value.slice(0, i + 1))?.value
})))

const drawdown = computed(() => signedReturn(maxDrawdown(shownDays.value), '%'))

// The opening total is no day: the axis counts from the next point, like the one of the PnL chart.
const firstDay = single ? 1 : 0
const x = (_: Point, i: number) => i - firstDay
const y = (point: Point) => point.value
const xTick = (i: number) => dayTick(shownDays.value, i + firstDay)
const tooltip = (point: Point) => {
  const amount = signedValue(point.value)
  return `<div>${point.day}</div><div>${chartMode.value === 'nav' ? amount.text : pnlHtml(amount)}</div>`
}
</script>

<template>
  <UCard :ui="{ root: 'overflow-visible', header: 'p-4!', body: 'px-0! pt-0! pb-3! max-sm:pr-3!' }">
    <template #header>
      <p v-if="account" class="text-sm font-medium text-highlighted">
        NAV
      </p>
      <div v-else class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <AppModeToggle v-model="chartMode" :items="chartModeOptions" />
        <div v-if="!strategy" class="flex items-center justify-between gap-4">
          <p class="text-sm tabular-nums">
            <span class="text-muted">Max drawdown: </span>
            <span
              class="font-medium"
              :class="signClass(drawdown.sign)"
            >{{ drawdown.text }}</span>
          </p>
          <USelect
            v-model="rangeDays"
            :items="chartRanges"
            value-key="value"
            aria-label="Cumulative PnL and NAV range"
            size="sm"
            class="w-28"
          />
        </div>
      </div>
    </template>

    <ClientOnly>
      <VisXYContainer
        :data="points"
        :margin="{ left: 12 }"
        :padding="{ top: 24, right: 16, bottom: 8, left: 16 }"
        :aria-label="account ? 'NAV' : 'Cumulative PnL or NAV'"
        class="h-72"
      >
        <VisLine
          :x="x"
          :y="y"
          color="var(--ui-primary)"
        />
        <VisAxis
          type="x"
          :tick-format="xTick"
          :min-max-ticks-only-when-width-is-less="400"
        />
        <VisAxis
          type="y"
          :tick-format="compactAmount"
        />
        <VisCrosshair
          :x="x"
          :y="y"
          color="var(--ui-primary)"
          :template="tooltip"
        />
        <VisTooltip />
      </VisXYContainer>
      <template #fallback>
        <div class="h-72" />
      </template>
    </ClientOnly>
  </UCard>
</template>

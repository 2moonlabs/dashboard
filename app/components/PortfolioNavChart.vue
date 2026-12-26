<script setup lang="ts">
import { VisAxis, VisCrosshair, VisLine, VisTooltip, VisXYContainer } from '@unovis/vue'
import { chartRanges, dayTick, periodPnl, type PortfolioDay } from '~/types/portfolio'

const props = defineProps<{
  days: PortfolioDay[]
}>()
const rangeDays = ref(180)
const shownDays = computed(() => props.days.slice(-rangeDays.value))

type ChartMode = 'nav' | 'pnl'
type Point = { day: string, value?: number }

const chartMode = ref<ChartMode>('pnl')
const chartModeOptions: { label: string, value: ChartMode }[] = [
  { label: 'Cumulative PnL', value: 'pnl' },
  { label: 'NAV', value: 'nav' }
]

const points = computed<Point[]>(() => shownDays.value.map(({ day, nav }, i) => ({
  day,
  value: chartMode.value === 'nav' ? nav : periodPnl(shownDays.value.slice(0, i + 1))?.value
})))

// Measured on compounded daily returns, so a withdrawal is not a drawdown.
const maxDrawdown = computed(() => {
  let level = 1
  let peak = 1
  let drawdown = 0

  for (const day of shownDays.value) {
    const ratio = periodPnl([day])?.ratio ?? null
    if (ratio === null) return signedReturn(null, '%')

    level *= 1 + ratio
    peak = Math.max(peak, level)
    drawdown = Math.min(drawdown, level / peak - 1)
  }

  return signedReturn(drawdown, '%')
})

const x = (_: Point, i: number) => i
const y = (point: Point) => point.value
const xTick = (i: number) => dayTick(shownDays.value, i)
const tooltip = (point: Point) => {
  const amount = signedAmount(point.value)
  return `<div>${point.day}</div><div>${chartMode.value === 'nav' ? amount.text : pnlHtml(amount)}</div>`
}
</script>

<template>
  <UCard :ui="{ root: 'overflow-visible', header: 'p-4!', body: 'px-0! pt-0! pb-3! max-sm:pr-3!' }">
    <template #header>
      <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div class="flex w-fit shrink-0 rounded-md border border-default p-0.5">
          <button
            v-for="option in chartModeOptions"
            :key="option.value"
            type="button"
            class="rounded px-2 py-1 text-sm font-medium transition"
            :class="chartMode === option.value ? 'bg-primary/12 text-primary' : 'text-muted hover:text-highlighted'"
            :aria-pressed="chartMode === option.value"
            @click="chartMode = option.value"
          >
            {{ option.label }}
          </button>
        </div>
        <div class="flex items-center justify-between gap-4">
          <p class="text-sm tabular-nums">
            <span class="text-muted">Max drawdown: </span>
            <span
              class="font-medium"
              :class="signClass(maxDrawdown.sign)"
            >{{ maxDrawdown.text }}</span>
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
        aria-label="Cumulative PnL or daily NAV of all accounts"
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
          :grid-line="false"
          :min-max-ticks-only-when-width-is-less="400"
        />
        <VisAxis
          type="y"
          :tick-format="compactAmount"
          :grid-line="false"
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

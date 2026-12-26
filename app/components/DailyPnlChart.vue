<script setup lang="ts">
import { VisAxis, VisCrosshair, VisStackedBar, VisTooltip, VisXYContainer } from '@unovis/vue'
import { chartRanges, dayTick, periodPnl, type PortfolioDay } from '~/types/portfolio'

const props = defineProps<{
  days: PortfolioDay[]
}>()
const rangeDays = ref(180)
const shownDays = computed(() => props.days.slice(-rangeDays.value))

const average = computed(() => {
  const total = periodPnl(shownDays.value)
  return signedAmount(total && total.value / shownDays.value.length)
})

const x = (_: PortfolioDay, i: number) => i
const y = ({ pnl }: PortfolioDay) => pnl
const color = ({ pnl }: PortfolioDay) => (pnl ?? 0) < 0 ? 'var(--color-pnl-down)' : 'var(--color-pnl-up)'
const xTick = (i: number) => dayTick(shownDays.value, i)
const tooltip = (day: PortfolioDay) => {
  const pnl = periodPnl([day])
  return `<div>${day.day}</div><div>${pnlHtml(signedAmount(pnl?.value))}&nbsp;&nbsp; ${pnlHtml(signedReturn(pnl?.ratio, 'bp'))}</div>`
}
</script>

<template>
  <UCard :ui="{ root: 'overflow-visible', header: 'p-4!', body: 'px-0! pt-0! pb-3! max-sm:pr-3!' }">
    <template #header>
      <div class="flex flex-col gap-3 text-sm sm:flex-row sm:items-center sm:justify-between">
        <p class="font-medium text-highlighted">
          Daily PnL
        </p>
        <div class="flex items-center justify-between gap-4">
          <p class="tabular-nums">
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
            aria-label="Daily PnL range"
            size="sm"
            class="w-28"
          />
        </div>
      </div>
    </template>

    <ClientOnly>
      <VisXYContainer
        :data="shownDays"
        :margin="{ left: 12 }"
        :padding="{ top: 24, right: 16, bottom: 8, left: 16 }"
        aria-label="Daily PnL of all accounts"
        class="h-72"
      >
        <VisStackedBar
          :x="x"
          :y="y"
          :color="color"
          :bar-max-width="24"
          :bar-padding="0.2"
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
          :color="color"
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

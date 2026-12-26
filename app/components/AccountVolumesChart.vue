<script setup lang="ts">
import { VisAxis, VisCrosshair, VisLine, VisScatter, VisTooltip, VisXYContainer } from '@unovis/vue'
import type { AccountVolumeHistoryPoint } from '~/types/accounts'

const props = defineProps<{
  data: AccountVolumeHistoryPoint[]
  loading?: boolean
}>()

type ChartPoint = {
  time: Date
  spotVolume: number | null
  futuresVolume: number | null
}

const maxVisibleScatterPoints = 300
const maxRenderedPoints = 1000
const compactNumberFormatter = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  maximumFractionDigits: 2
})
const fullNumberFormatter = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 2
})

const points = computed<ChartPoint[]>(() =>
  props.data
    .map(row => ({
      time: new Date(row.snapshot_ts),
      spotVolume: row.spot_volume_30d,
      futuresVolume: row.futures_volume_30d
    }))
    .filter(point => Number.isFinite(point.time.getTime()))
    .sort((a, b) => a.time.getTime() - b.time.getTime())
)

function downsample(data: ChartPoint[]) {
  if (data.length <= maxRenderedPoints) return data

  const selected = new Set([0, data.length - 1])
  const keys = ['spotVolume', 'futuresVolume'] as const
  const bucketCount = Math.floor((maxRenderedPoints - 2) / (keys.length * 3))

  for (let bucket = 0; bucket < bucketCount; bucket++) {
    const start = Math.floor(bucket * data.length / bucketCount)
    const end = Math.floor((bucket + 1) * data.length / bucketCount)

    for (const key of keys) {
      let min = -1
      let max = -1
      let missing = -1

      for (let index = start; index < end; index++) {
        const value = data[index]![key]
        if (value === null) {
          if (missing < 0) missing = index
        } else {
          if (min < 0 || value < data[min]![key]!) min = index
          if (max < 0 || value > data[max]![key]!) max = index
        }
      }

      if (min >= 0) selected.add(min)
      if (max >= 0) selected.add(max)
      if (missing >= 0) selected.add(missing)
    }
  }

  return [...selected].sort((a, b) => a - b).map(index => data[index]!)
}

const chartPoints = computed(() => downsample(points.value))
const latest = computed(() => points.value[points.value.length - 1])
const hasChartData = computed(() => points.value.some(
  point => point.spotVolume !== null || point.futuresVolume !== null
))
const showScatter = computed(() => chartPoints.value.length <= maxVisibleScatterPoints)
const x = (point: ChartPoint) => point.time.getTime()

// The legend shows and hides each one.
const series = reactive([
  { key: 'spotVolume' as const, label: 'Spot', color: 'var(--ui-primary)', y: (point: ChartPoint) => point.spotVolume ?? undefined, visible: true },
  { key: 'futuresVolume' as const, label: 'Futures', color: 'var(--ui-info)', y: (point: ChartPoint) => point.futuresVolume ?? undefined, visible: true }
])
const visibleSeries = computed(() => series.filter(({ key, visible }) =>
  visible && points.value.some(point => point[key] !== null)
))
// A hidden line stays in the chart without values: taking it out would make it vanish at once instead of fading.
const hidden = () => undefined
// Only that is animated. Other data gets a new chart, as lines with gaps would tangle on the way to it.
const duration = ref(0)
const version = ref(0)
watch(chartPoints, () => {
  duration.value = 0
  version.value++
})
// The crosshair ignores accessors that change after it is mounted, so these check the visibility themselves.
const crosshairY = series.map(item => (point: ChartPoint) => item.visible ? item.y(point) : undefined)

function toggle(item: { visible: boolean }) {
  duration.value = 600
  item.visible = !item.visible
}

function formatVolume(value: number | null, compact = false) {
  if (value === null) return '-'
  return (compact ? compactNumberFormatter : fullNumberFormatter).format(value)
}

function formatUtcDateTime(date: Date) {
  return `${date.toISOString().slice(0, 16).replace('T', ' ')} UTC`
}

function formatUtcTick(value: number) {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return ''
  return date.toISOString().slice(5, 16).replace('T', ' ')
}

// Close ticks can share a compact label, so those are written in full.
const yTicks = (value: number, _index: number, ticks: number[]) =>
  formatVolume(value, new Set(ticks.map(tick => formatVolume(tick, true))).size === ticks.length)
const tooltipTemplate = (point: ChartPoint) => {
  const volumes = visibleSeries.value.map(({ key, label }) => `${label}: ${formatVolume(point[key])}`)
  return `<div>${formatUtcDateTime(point.time)}</div><div>${volumes.join('&nbsp;&nbsp; ')}</div>`
}
</script>

<template>
  <UCard :ui="{ root: 'overflow-visible', header: 'p-4!', body: 'px-0! pt-0! pb-3!' }">
    <template #header>
      <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <button
            v-for="item in series"
            :key="item.key"
            type="button"
            class="flex items-center gap-1.5 text-muted transition"
            :class="{ 'opacity-40': !item.visible }"
            :aria-pressed="item.visible"
            @click="toggle(item)"
          >
            <span class="size-2 rounded-full" :style="{ background: item.color }" />
            {{ item.label }}
          </button>
        </div>
        <div v-if="latest" class="flex flex-wrap gap-x-4 gap-y-1 text-sm tabular-nums sm:justify-end">
          <p v-for="item in series" :key="item.key" class="whitespace-nowrap">
            <span class="text-muted">{{ item.label }}: </span>
            <span class="font-medium text-highlighted">{{ formatVolume(latest[item.key]) }}</span>
          </p>
        </div>
      </div>
    </template>

    <div class="relative h-96">
      <ClientOnly>
        <VisXYContainer
          v-if="hasChartData"
          :key="version"
          :data="chartPoints"
          :duration="duration"
          :padding="{ top: 24, right: 16, bottom: 8, left: 16 }"
          aria-label="Rolling 30-day spot and futures volume history"
          class="h-96"
        >
          <VisLine
            v-for="item in series"
            :key="item.key"
            :x="x"
            :y="item.visible ? item.y : hidden"
            :color="item.color"
          />
          <template v-if="showScatter">
            <VisScatter
              v-for="item in visibleSeries"
              :key="item.key"
              :x="x"
              :y="item.y"
              :size="4"
              :color="item.color"
            />
          </template>
          <VisAxis
            type="x"
            :x="x"
            :tick-format="formatUtcTick"
          />
          <!-- Without a line it would show a made-up scale from 0 to 1. With v-if it would come back too late to be drawn. -->
          <VisAxis
            type="y"
            :tick-format="yTicks"
            :tick-values="visibleSeries.length ? undefined : []"
          />
          <VisCrosshair
            :x="x"
            :y="crosshairY"
            :color="series.map(item => item.color)"
            :template="tooltipTemplate"
          />
          <VisTooltip />
        </VisXYContainer>
        <div
          v-else-if="loading"
          class="flex h-96 items-center justify-center text-muted"
        >
          <UIcon name="i-lucide-loader-circle" class="size-5 animate-spin" />
        </div>
        <div
          v-else
          class="flex h-96 items-center justify-center text-sm text-muted"
        >
          No volume history for this account and range.
        </div>
        <template #fallback>
          <div class="h-96" />
        </template>
      </ClientOnly>

      <div
        v-if="loading && hasChartData"
        class="pointer-events-none absolute inset-0 flex items-center justify-center bg-default/60"
      >
        <UIcon name="i-lucide-loader-circle" class="size-5 animate-spin text-muted" />
      </div>
    </div>
  </UCard>
</template>

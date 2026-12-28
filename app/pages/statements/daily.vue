<script setup lang="ts">
import { periodPnl } from '~/types/portfolio'
import type { StatementColumn, StatementFigures } from '~/types/statements'

type StatementMode = 'pnl' | 'bp' | 'nav'

const modeOptions: { label: string, value: StatementMode }[] = [
  { label: 'PnL', value: 'pnl' },
  { label: 'PnL (bp)', value: 'bp' },
  { label: 'NAV', value: 'nav' }
]

const isoDay = (time: number) => new Date(time).toISOString().slice(0, 10)

// Back to May 2026, when the snapshots begin.
const now = new Date()
const months = Array.from(
  { length: (now.getUTCFullYear() - 2026) * 12 + now.getUTCMonth() - 3 },
  (_, i) => isoDay(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i)).slice(0, 7)
)
const recent = 'Last 14 days'

// These outlive the page, for the way back from an account.
const mode = useState<StatementMode>('statements-mode', () => 'pnl')
const range = useState('statements-range', () => recent)

const {
  data: periods,
  status,
  error,
  refresh
} = await useAccountStatements('day', () => {
  if (range.value === recent) return { p_since: isoDay(Date.now() - 13 * 24 * 60 * 60 * 1000) }

  const [year, month] = range.value.split('-').map(Number)
  return { p_since: `${range.value}-01`, p_until: isoDay(Date.UTC(year!, month!, 0)) }
})

// Of a row on one day, or over all shown.
const values: Record<StatementMode, (row: StatementFigures[], day?: string) => number | null | undefined> = {
  pnl: (row, day) => periodPnl(row, day)?.value,
  bp: (row, day) => {
    const ratio = periodPnl(row, day)?.ratio
    return ratio && ratio * 10000
  },
  nav: (row, day) => row.find(figures => figures.day === day)?.nav
}

const columns = computed<StatementColumn[]>(() => {
  const value = values[mode.value]
  const pnl = mode.value !== 'nav'
  const days = [...new Set(periods.value.map(({ day }) => day))].reverse()

  return [
    ...(pnl ? [{ id: 'total', header: 'Total', class: 'border-r border-default', pnl, value }] : []),
    ...days.map(day => ({ id: day, header: day.slice(5), pnl, value: (row: StatementFigures[]) => value(row, day) }))
  ]
})
</script>

<template>
  <AccountStatement
    title="Daily Statement"
    :periods="periods"
    :columns="columns"
    :loading="status === 'pending'"
    :error="error"
    @refresh="refresh"
  >
    <template #header>
      <div class="flex flex-wrap items-center justify-between gap-3">
        <AppModeToggle v-model="mode" :items="modeOptions" />
        <USelect
          v-model="range"
          :items="[recent, ...months]"
          aria-label="Days shown"
          size="sm"
          class="w-36"
        />
      </div>
    </template>
  </AccountStatement>
</template>

<script setup lang="ts">
import type { StatementColumn, StatementFigures } from '~/types/statements'

// These outlive the page, for the way back from an account. Until toggled, only the latest month is open.
const showAllMonths = useState('statements-all-months', () => false)
const toggledMonths = useState<string[]>('statements-toggled-months', () => [])

const {
  data: statements,
  status,
  error,
  refresh
} = await useAccountStatements('month', () => ({ p_since: '2026-01-01' }))

const months = computed(() =>
  [...new Set(statements.value.map(({ day }) => day))].slice(showAllMonths.value ? 0 : -6)
)
const periods = computed(() => statements.value.filter(({ day }) => months.value.includes(day)))

function toggleMonth(month: string) {
  toggledMonths.value = toggledMonths.value.includes(month)
    ? toggledMonths.value.filter(toggled => toggled !== month)
    : [...toggledMonths.value, month]
}

function monthHeader(month: string, open: boolean) {
  return h('button', {
    'type': 'button',
    'class': ['inline-flex items-center gap-1.5 transition', open ? 'text-highlighted' : 'hover:text-highlighted'],
    'aria-expanded': open,
    'onClick': () => toggleMonth(month)
  }, [
    h('span', month.slice(0, 7)),
    h(resolveComponent('UIcon'), { name: open ? 'i-lucide-minus' : 'i-lucide-plus', class: 'size-3 shrink-0' })
  ])
}

const columns = computed<StatementColumn[]>(() => months.value.flatMap((month) => {
  const open = toggledMonths.value.includes(month) !== (month === months.value.at(-1))
  const inMonth = (row: StatementFigures[]) => row.find(({ day }) => day === month)
  const details: StatementColumn[] = [
    // None is a dash rather than 0.00.
    { id: `${month}-transfer`, header: 'Transfer', class: 'bg-elevated/50', value: row => inMonth(row)?.transfer || null },
    { id: `${month}-pnl`, header: 'PnL', class: 'bg-elevated/50', pnl: true, value: row => inMonth(row)?.pnl }
  ]

  return [
    ...(open ? details : []),
    { id: month, header: () => monthHeader(month, open), value: row => inMonth(row)?.nav }
  ]
}))
</script>

<template>
  <AccountStatement
    title="Monthly Statement"
    :periods="periods"
    :columns="columns"
    cents
    :loading="status === 'pending'"
    :error="error"
    @refresh="refresh"
  >
    <template #toggles>
      <UCheckbox
        v-model="showAllMonths"
        label="Show all months"
        size="sm"
        class="items-center"
      />
    </template>
  </AccountStatement>
</template>

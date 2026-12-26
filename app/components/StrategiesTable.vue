<script setup lang="ts">
import type { HeaderContext, SortingState } from '@tanstack/table-core'
import type { TableColumn } from '@nuxt/ui'
import type { AccountRef } from '~/types/accounts'
import { accountRefKey, accountRefLabel } from '~/types/accounts'
import type { StrategyAccount, StrategyPeriodPnl, StrategyServer, StrategyWithAccounts } from '~/types/strategies'

const props = defineProps<{
  data: StrategyWithAccounts[]
  loading?: boolean
  showQuarter?: boolean
  showYear?: boolean
}>()

const emit = defineEmits<{
  editStrategy: [strategy: StrategyWithAccounts]
}>()

const now = useState('strategy-table-now', () => Date.now())
const sorting = ref<SortingState>([{ id: 'strategy_name', desc: false }])
const sortingOptions = {
  enableMultiSort: false,
  enableSortingRemoval: false,
  sortDescFirst: false
}

watch(() => props.data, () => {
  now.value = Date.now()
})

interface AccountGroup {
  account: AccountRef
  assets: (string | null)[]
}

interface ServerGroup {
  server: string
  entries: StrategyServer[]
}

// NAV runs to six figures, where cents are noise.
const navFormatter = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 0
})

// Fixed decimals so the right-aligned amounts line up on the decimal point.
const pnlValueFormatter = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
})

type ReturnUnit = 'bp' | '%'

// Percent periods keep two decimals: at one, a quiet week reads as a wall of 0.0 %.
const returnUnits: Record<ReturnUnit, { multiplier: number, formatter: Intl.NumberFormat }> = {
  'bp': {
    multiplier: 10000,
    formatter: new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
  },
  '%': {
    multiplier: 100,
    formatter: new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  }
}

function placeholder() {
  return h('span', { class: 'text-muted' }, '-')
}

// Missing snapshots are skipped rather than nulling the whole footer: the total
// row sums whatever the visible rows actually report.
function sumTotal() {
  let sum: number | null = null

  for (const strategy of props.data) {
    const value = strategy.snapshot?.total
    if (value === null || value === undefined) continue
    sum = (sum ?? 0) + value
  }

  return sum
}

// PnL and capital base are summed over the same strategies, so the footer ratio
// is the Modified Dietz return of that combined cohort. The cohort's period opens
// at its earliest baseline, so a strategy that started later has its base scaled
// to the share of the period it ran. A strategy missing this period (a transfer
// that could not be priced, say) contributes to neither side.
function sumPeriod(key: 'today' | 'this_week' | 'this_month' | 'this_quarter' | 'this_year'): StrategyPeriodPnl | null {
  const pnls = props.data.flatMap(strategy => strategy.snapshot?.[key] ?? [])
  if (!pnls.length) return null

  // Zero while the period's first snapshot is still the latest one.
  const span = Math.max(...pnls.map(pnl => pnl.span))

  return {
    value: pnls.reduce((sum, pnl) => sum + pnl.value, 0),
    basis: pnls.reduce((sum, pnl) => sum + pnl.basis * (span ? pnl.span / span : 1), 0),
    span
  }
}

const totals = computed(() => ({
  total: sumTotal(),
  today: sumPeriod('today'),
  thisWeek: sumPeriod('this_week'),
  thisMonth: sumPeriod('this_month'),
  thisQuarter: sumPeriod('this_quarter'),
  thisYear: sumPeriod('this_year')
}))

// Functional components so the footer reuses the exact cell renderers below;
// the object is stable, so Vue does not remount them on every render.
const totalCells = {
  total: () => navCell(totals.value.total),
  today: () => pnlCell(totals.value.today, 'bp'),
  thisWeek: () => pnlCell(totals.value.thisWeek, '%'),
  thisMonth: () => pnlCell(totals.value.thisMonth, '%'),
  thisQuarter: () => pnlCell(totals.value.thisQuarter, '%'),
  thisYear: () => pnlCell(totals.value.thisYear, '%')
}

function sortIcon(direction: false | 'asc' | 'desc') {
  if (direction === 'asc') return 'i-lucide-arrow-up'
  if (direction === 'desc') return 'i-lucide-arrow-down'
  return 'i-lucide-arrow-up-down'
}

function sortableHeader(label: string, align: 'left' | 'right' = 'left') {
  return ({ column }: HeaderContext<StrategyWithAccounts, unknown>) => h(
    'button',
    {
      type: 'button',
      class: [
        'inline-flex w-full items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-muted transition hover:text-highlighted',
        align === 'right' ? 'justify-end text-right' : 'justify-start text-left'
      ].join(' '),
      onClick: column.getToggleSortingHandler()
    },
    [
      h('span', label),
      h(resolveComponent('UIcon'), {
        name: sortIcon(column.getIsSorted()),
        class: 'size-3.5 shrink-0'
      })
    ]
  )
}

function navCell(value: number | null | undefined) {
  if (value === null || value === undefined) return placeholder()

  return h('span', { class: 'tabular-nums text-[13px] font-medium text-highlighted' }, signedNumber(value, navFormatter).text)
}

// Sign and colour follow the rounded figure, so a value that displays as zero
// carries neither a minus sign nor a profit or loss colour.
function signedNumber(value: number, formatter: Intl.NumberFormat) {
  const factor = 10 ** (formatter.resolvedOptions().maximumFractionDigits ?? 0)
  const magnitude = Math.round(Math.abs(value) * factor) / factor
  const sign = magnitude === 0 ? 0 : Math.sign(value)

  return {
    sign,
    text: `${sign < 0 ? '-' : ''}${formatter.format(magnitude)}`
  }
}

function signClass(sign: number) {
  if (sign < 0) return 'text-pnl-down'
  if (sign > 0) return 'text-pnl-up'
  return 'text-muted'
}

function relativePnl(pnl: StrategyPeriodPnl) {
  // A non-positive capital base (early withdrawals exceeding the baseline, or a
  // corrupt snapshot) has no meaningful ratio, so none is shown.
  if (pnl.basis <= 0) return null

  return pnl.value / pnl.basis
}

// Rows sort by the return they show, not the amount under it; a period with
// no ratio sorts last, like a missing one.
function sortReturn(pnl: StrategyPeriodPnl | null | undefined) {
  return (pnl && relativePnl(pnl)) ?? undefined
}

function pnlCell(pnl: StrategyPeriodPnl | null | undefined, unit: ReturnUnit) {
  if (!pnl) return placeholder()

  const ratio = relativePnl(pnl)
  const { multiplier, formatter } = returnUnits[unit]
  const shown = ratio === null ? null : signedNumber(ratio * multiplier, formatter)

  return h('div', { class: 'flex flex-col items-end gap-0.5' }, [
    shown === null
      ? placeholder()
      : h('span', { class: `${signClass(shown.sign)} tabular-nums text-[13px] font-medium` }, `${shown.text} ${unit}`),
    h('span', { class: 'tabular-nums text-[11px] text-muted' }, signedNumber(pnl.value, pnlValueFormatter).text)
  ])
}

function ageSeconds(value: string | null | undefined) {
  if (!value) return null

  const diffMs = now.value - new Date(value).getTime()
  if (!Number.isFinite(diffMs)) return null

  return Math.max(0, Math.floor(diffMs / 1000))
}

function formatAge(seconds: number) {
  if (seconds < 60) {
    const unit = seconds === 1 ? 'second' : 'seconds'
    return `${seconds} ${unit} ago`
  }

  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) {
    const unit = minutes === 1 ? 'minute' : 'minutes'
    return `${minutes} ${unit} ago`
  }

  const hours = Math.floor(minutes / 60)
  if (hours < 24) {
    const unit = hours === 1 ? 'hour' : 'hours'
    return `${hours} ${unit} ago`
  }

  const days = Math.floor(hours / 24)
  const unit = days === 1 ? 'day' : 'days'
  return `${days} ${unit} ago`
}

function formatActivity(seconds: number) {
  if (seconds < 60) return `${seconds}s`

  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m`

  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h`

  return `${Math.floor(hours / 24)}d`
}

// Order recency escalates through two orange steps, which stay clear of both
// the profit (lime) and the loss (red) colour.
const staleOrderClass = 'text-stale-strong'

function orderActivityClass(seconds: number) {
  if (seconds <= 10 * 60) return 'text-highlighted'
  if (seconds <= 30 * 60) return 'text-stale'
  return staleOrderClass
}

function sortText(value: string | null | undefined) {
  const trimmed = value?.trim()
  return trimmed || undefined
}

function sortNumber(value: number | null | undefined) {
  return value ?? undefined
}

function sortTime(value: string | null | undefined) {
  if (!value) return undefined

  const timestamp = new Date(value).getTime()
  return Number.isFinite(timestamp) ? timestamp : undefined
}

function activitySortTime(row: StrategyWithAccounts) {
  return sortTime(row.snapshot?.last_order_placed_at) ?? sortTime(row.snapshot?.last_trade_filled_at)
}

function strategyTags(row: StrategyWithAccounts) {
  return row.tags
}

function groupedAccounts(accounts: StrategyAccount[]) {
  const groups = new Map<string, AccountGroup>()

  for (const account of accounts) {
    const key = accountRefKey(account)
    const group = groups.get(key) ?? {
      account,
      assets: []
    }

    group.assets.push(account.asset)
    groups.set(key, group)
  }

  return [...groups.values()]
}

function accountAssets(assets: (string | null)[]) {
  return assets.filter((asset): asset is string => Boolean(asset))
}

function accountsSortValue(accounts: StrategyAccount[]) {
  const labels = groupedAccounts(accounts).map((group) => {
    const assets = accountAssets(group.assets)
    return [accountRefLabel(group.account), ...assets].join(' ')
  })

  return sortText(labels.join(' '))
}

// A strategy can run several dashboards on one host, so the host is printed
// once per group and its roles are listed under it.
function groupedServers(servers: StrategyServer[]) {
  const groups = new Map<string, ServerGroup>()

  for (const server of servers) {
    const group = groups.get(server.server) ?? {
      server: server.server,
      entries: []
    }

    group.entries.push(server)
    groups.set(server.server, group)
  }

  return [...groups.values()]
}

function serversSortValue(servers: StrategyServer[]) {
  const labels = groupedServers(servers).map(group => [
    group.server,
    ...group.entries.map(entry => entry.label)
  ].join(' '))

  return sortText(labels.join(' '))
}

// Wider than the usual placeholder so a silent strategy stands out in the column.
const activityEmptyMark = '--'

function activityLine(label: string, value: string | null | undefined, className: string, emptyClass = 'text-muted') {
  const seconds = ageSeconds(value)

  return h('div', { class: 'grid grid-cols-[2.5rem_auto] items-baseline gap-2' }, [
    h('span', { class: 'text-[10px] uppercase tracking-wide text-muted' }, label),
    seconds === null
      ? h('span', { class: emptyClass }, activityEmptyMark)
      : h('span', {
          class: `${className} tabular-nums`,
          title: formatAge(seconds)
        }, formatActivity(seconds))
  ])
}

function activityCell(row: StrategyWithAccounts) {
  const orderSeconds = ageSeconds(row.snapshot?.last_order_placed_at)

  return h('div', { class: 'space-y-0.5' }, [
    activityLine(
      'Order',
      row.snapshot?.last_order_placed_at,
      orderSeconds === null ? 'text-highlighted' : orderActivityClass(orderSeconds),
      // A missing order timestamp is a stall, not unknown data: flag it like a stale order.
      staleOrderClass
    ),
    activityLine('Trade', row.snapshot?.last_trade_filled_at, 'text-highlighted')
  ])
}

const allColumns: TableColumn<StrategyWithAccounts>[] = [
  {
    accessorKey: 'strategy_name',
    header: sortableHeader('Strategy'),
    sortingFn: 'alphanumeric',
    sortUndefined: 'last',
    cell: ({ row }) => {
      const tags = strategyTags(row.original)

      return h('div', { class: 'space-y-1' }, [
        h('div', { class: 'flex min-w-0 flex-wrap items-center gap-1.5' }, [
          h('span', { class: 'font-medium lowercase text-highlighted' }, row.original.strategy_name),
          row.original.active
            ? null
            : h(resolveComponent('UBadge'), {
                color: 'neutral',
                variant: 'soft',
                size: 'sm'
              }, () => 'inactive')
        ]),
        h('div', { class: 'flex flex-wrap items-center gap-1' }, [
          // Record id, deliberately not a badge: it is unique per row and not
          // filterable, unlike the tags it sits next to. It doubles as the edit
          // control, so it is a real button for keyboard users; like the server
          // links, it gets no hover styling.
          h('button', {
            'type': 'button',
            'class': 'font-mono text-[10px] tabular-nums text-muted',
            'aria-label': `Edit ${row.original.strategy_name} (#${row.original.id})`,
            'onClick': () => emit('editStrategy', row.original)
          }, `#${row.original.id}`),
          ...tags.map(tag => h(resolveComponent('UBadge'), {
            color: 'neutral',
            variant: 'soft',
            size: 'sm'
          }, () => tag))
        ])
      ])
    }
  },
  {
    id: 'account',
    accessorFn: row => accountsSortValue(row.accounts),
    header: sortableHeader('Account'),
    sortingFn: 'alphanumeric',
    sortUndefined: 'last',
    cell: ({ row }) => {
      const groups = groupedAccounts(row.original.accounts)
      if (!groups.length) return placeholder()

      return h(
        'div',
        { class: 'space-y-1.5' },
        groups.map((group) => {
          const assets = accountAssets(group.assets)

          return h('div', { class: 'space-y-0.5' }, [
            h('div', { class: 'font-mono text-xs text-highlighted' }, accountRefLabel(group.account)),
            assets.length
              ? h(
                  'div',
                  { class: 'flex flex-wrap gap-1' },
                  assets.map(asset => h(resolveComponent('UBadge'), {
                    color: 'neutral',
                    variant: 'soft',
                    size: 'sm'
                  }, () => asset))
                )
              : null
          ])
        })
      )
    }
  },
  {
    id: 'server',
    accessorFn: row => serversSortValue(row.servers),
    header: sortableHeader('Server'),
    sortingFn: 'alphanumeric',
    sortUndefined: 'last',
    cell: ({ row }) => {
      const groups = groupedServers(row.original.servers)
      if (!groups.length) return placeholder()

      return h(
        'div',
        { class: 'space-y-1' },
        groups.map(group => h(
          'div',
          {
            key: group.server,
            // w-fit keeps the auto columns at content width: an auto track in a
            // full-width grid would stretch into the cell's slack.
            class: 'grid w-fit grid-cols-[auto_auto] items-baseline gap-x-1.5 gap-y-1 whitespace-nowrap'
          },
          [
            h('span', { class: 'text-muted' }, group.server),
            // col-start-2 puts every role under the first one, leaving the host
            // column blank from the second row on.
            ...group.entries.map(server => h(
              'a',
              {
                key: server.id,
                href: server.url,
                target: '_blank',
                rel: 'noopener noreferrer',
                class: 'col-start-2 text-highlighted'
              },
              server.label
            ))
          ]
        ))
      )
    }
  },
  {
    id: 'activity',
    accessorFn: row => activitySortTime(row),
    header: sortableHeader('Activity'),
    sortUndefined: 'last',
    cell: ({ row }) => activityCell(row.original)
  },
  {
    id: 'todayPnl',
    accessorFn: row => sortReturn(row.snapshot?.today),
    header: sortableHeader('Today', 'right'),
    sortUndefined: 'last',
    meta: {
      class: {
        th: 'text-right',
        td: 'text-right'
      }
    },
    cell: ({ row }) => pnlCell(row.original.snapshot?.today, 'bp')
  },
  {
    id: 'weekPnl',
    accessorFn: row => sortReturn(row.snapshot?.this_week),
    header: sortableHeader('This week', 'right'),
    sortUndefined: 'last',
    meta: {
      class: {
        th: 'text-right',
        td: 'text-right'
      }
    },
    cell: ({ row }) => pnlCell(row.original.snapshot?.this_week, '%')
  },
  {
    id: 'monthPnl',
    accessorFn: row => sortReturn(row.snapshot?.this_month),
    header: sortableHeader('This month', 'right'),
    sortUndefined: 'last',
    meta: {
      class: {
        th: 'text-right',
        td: 'text-right'
      }
    },
    cell: ({ row }) => pnlCell(row.original.snapshot?.this_month, '%')
  },
  {
    id: 'quarterPnl',
    accessorFn: row => sortReturn(row.snapshot?.this_quarter),
    header: sortableHeader('This quarter', 'right'),
    sortUndefined: 'last',
    meta: {
      class: {
        th: 'text-right',
        td: 'text-right'
      }
    },
    cell: ({ row }) => pnlCell(row.original.snapshot?.this_quarter, '%')
  },
  {
    id: 'yearPnl',
    accessorFn: row => sortReturn(row.snapshot?.this_year),
    header: sortableHeader('This year', 'right'),
    sortUndefined: 'last',
    meta: {
      class: {
        th: 'text-right',
        td: 'text-right'
      }
    },
    cell: ({ row }) => pnlCell(row.original.snapshot?.this_year, '%')
  },
  {
    id: 'total',
    accessorFn: row => sortNumber(row.snapshot?.total),
    header: sortableHeader('NAV', 'right'),
    sortUndefined: 'last',
    meta: {
      class: {
        th: 'text-right',
        td: 'text-right'
      }
    },
    cell: ({ row }) => navCell(row.original.snapshot?.total)
  }
]

// The long-horizon periods are opt-in from the page's filter bar, so the table
// drops their columns rather than rendering them empty.
const hiddenColumnIds = computed(() => {
  const hidden = new Set<string>()

  if (!props.showQuarter) hidden.add('quarterPnl')
  if (!props.showYear) hidden.add('yearPnl')

  return hidden
})

const columns = computed(() => allColumns.filter(column => !hiddenColumnIds.value.has(column.id ?? '')))

// Hiding the column the table is sorted by would leave the sort pinned to a
// column that is no longer there, so fall back to the default order.
watch(hiddenColumnIds, (hidden) => {
  if (!sorting.value.some(entry => hidden.has(entry.id))) return

  sorting.value = [{ id: 'strategy_name', desc: false }]
})
</script>

<template>
  <UCard :ui="{ body: 'p-0 sm:p-0' }">
    <UTable
      v-model:sorting="sorting"
      :data="data"
      :columns="columns"
      :loading="loading"
      :sorting-options="sortingOptions"
      :ui="tableUi()"
      sticky
    >
      <template #empty>
        <div class="flex items-center justify-center py-10 text-sm text-muted">
          No strategies
        </div>
      </template>

      <template #body-bottom>
        <tr v-if="data.length" class="border-t-2 border-default bg-elevated/40">
          <td class="px-4 py-2 text-xs font-medium uppercase tracking-wider text-muted whitespace-nowrap">
            Total
          </td>
          <td class="px-4 py-2 whitespace-nowrap" />
          <td class="px-4 py-2 whitespace-nowrap" />
          <td class="px-4 py-2 whitespace-nowrap" />
          <td class="px-4 py-2 text-right whitespace-nowrap">
            <component :is="totalCells.today" />
          </td>
          <td class="px-4 py-2 text-right whitespace-nowrap">
            <component :is="totalCells.thisWeek" />
          </td>
          <td class="px-4 py-2 text-right whitespace-nowrap">
            <component :is="totalCells.thisMonth" />
          </td>
          <td v-if="showQuarter" class="px-4 py-2 text-right whitespace-nowrap">
            <component :is="totalCells.thisQuarter" />
          </td>
          <td v-if="showYear" class="px-4 py-2 text-right whitespace-nowrap">
            <component :is="totalCells.thisYear" />
          </td>
          <td class="px-4 py-2 text-right whitespace-nowrap">
            <component :is="totalCells.total" />
          </td>
        </tr>
      </template>
    </UTable>
  </UCard>
</template>

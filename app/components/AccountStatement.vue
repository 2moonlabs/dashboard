<script setup lang="ts">
import type { TableColumn, TableRow } from '@nuxt/ui'
import { accountRefKey, matchesAccountFilter, noAccountFilter } from '~/types/accounts'
import { statementRows, type StatementColumn, type StatementPeriod, type StatementRow } from '~/types/statements'

const props = defineProps<{
  title: string
  periods: StatementPeriod[]
  columns: StatementColumn[]
  cents?: boolean
  loading?: boolean
  error?: Error
}>()

const emit = defineEmits<{
  refresh: []
}>()

// Shared by the statement pages. It outlives them, for the way back from an account.
const filter = useState('statements-filter', noAccountFilter)
const rows = computed(() => statementRows(props.periods.filter(period => matchesAccountFilter(filter.value, period))))

const summary = computed(() => {
  const shown = rows.value.filter(({ account }) => account).length
  const accounts = new Set(props.periods.map(accountRefKey)).size

  return `${snapshotLabel(props.periods.at(-1)?.snapshot_ts)} · Showing ${shown} of ${accounts} accounts`
})

function accountCell({ account, label }: StatementRow) {
  return account
    ? h(resolveComponent('AccountLink'), { account, class: 'font-mono text-xs text-highlighted' })
    : h('span', { class: 'text-xs font-medium uppercase tracking-wider text-muted' }, label)
}

function figureCell({ account, periods }: StatementRow, { value, pnl }: StatementColumn) {
  const { sign, text } = (props.cents ? signedCents : signedAmount)(value(periods))

  return h('span', {
    class: ['tabular-nums text-[13px]', sign && !pnl ? 'text-highlighted' : signClass(sign), account ? '' : 'font-semibold']
  }, text)
}

const tableColumns = computed<TableColumn<StatementRow>[]>(() => {
  const pinned = 'sm:sticky sm:left-0 sm:z-1 bg-inherit'

  return [
    {
      id: 'account',
      header: 'Account',
      meta: { class: { th: pinned, td: pinned } },
      cell: ({ row }) => accountCell(row.original)
    },
    ...props.columns.map((column): TableColumn<StatementRow> => {
      const className = `text-right ${column.class ?? ''}`

      return {
        id: column.id,
        header: column.header,
        meta: { class: { th: className, td: className } },
        cell: ({ row }) => figureCell(row.original, column)
      }
    })
  ]
})

const ui = tableUi({
  tr: 'bg-default hover:bg-raised',
  th: 'px-3 first:pl-4 last:pr-4 font-medium uppercase tracking-wider text-muted',
  td: 'px-3 first:pl-4 last:pr-4'
})
const tableMeta = {
  class: {
    tr: ({ original }: TableRow<StatementRow>) => original.account ? '' : 'bg-raised last:border-t-2 last:border-default'
  }
}
</script>

<template>
  <AppPage :title="title" :description="summary">
    <template #actions>
      <AppRefreshButton :loading="loading" @refresh="emit('refresh')" />
    </template>

    <template #toolbar>
      <AccountFilters v-model="filter" :accounts="periods" />
    </template>

    <template v-if="$slots.toggles" #toggles>
      <slot name="toggles" />
    </template>

    <template #default>
      <div class="space-y-4">
        <UAlert
          v-if="error"
          color="error"
          variant="soft"
          icon="i-lucide-triangle-alert"
          title="Failed to load the statement"
          :description="error.message"
        />

        <UCard :ui="{ header: 'p-4!', body: 'p-0 sm:p-0' }">
          <template v-if="$slots.header" #header>
            <slot name="header" />
          </template>

          <UTable
            :data="rows"
            :columns="tableColumns"
            :loading="loading"
            :meta="tableMeta"
            :ui="ui"
          >
            <template #empty>
              <div class="flex items-center justify-center py-10 text-sm text-muted">
                No accounts
              </div>
            </template>
          </UTable>
        </UCard>
      </div>
    </template>
  </AppPage>
</template>

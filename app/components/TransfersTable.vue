<script setup lang="ts">
import { format } from 'date-fns'
import type { TableColumn } from '@nuxt/ui'
import type { AccountTransfer } from '~/types/accounts'
import { transferSideAccount } from '~/types/accounts'

const props = defineProps<{
  data: AccountTransfer[]
  loading?: boolean
  // For the page of one account: with a title, and in UTC like the chart there. Otherwise the time
  // is the local one, as in the form that adds transfers.
  account?: boolean
}>()

function formatTime(value: string) {
  return props.account ? utcTime(value) : format(new Date(value), 'yyyy-MM-dd HH:mm:ss')
}

function accountCell(transfer: AccountTransfer, side: 'from' | 'to') {
  const account = transferSideAccount(transfer, side)

  return account
    ? h(resolveComponent('AccountLink'), { account, class: 'font-mono text-xs' })
    : h('span', { class: 'font-mono text-xs' }, 'External')
}

function formatType(value: string) {
  const label = value.replaceAll('_', ' ')
  return label.charAt(0).toUpperCase() + label.slice(1)
}

function formatAmount(value: number) {
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 12
  }).format(value)
}

const columns: TableColumn<AccountTransfer>[] = [
  {
    accessorKey: 'id',
    header: 'ID',
    cell: ({ row }) => h('span', { class: 'tabular-nums' }, `#${row.original.id}`)
  },
  {
    accessorKey: 'ts',
    header: props.account ? 'Time (UTC)' : 'Time',
    cell: ({ row }) => h('span', { class: 'tabular-nums' }, formatTime(row.original.ts))
  },
  {
    accessorKey: 'transfer_type',
    header: 'Type',
    cell: ({ row }) => formatType(row.original.transfer_type)
  },
  {
    id: 'from',
    header: 'From',
    cell: ({ row }) => accountCell(row.original, 'from')
  },
  {
    id: 'to',
    header: 'To',
    cell: ({ row }) => accountCell(row.original, 'to')
  },
  {
    accessorKey: 'asset',
    header: 'Asset'
  },
  {
    accessorKey: 'amount',
    header: 'Amount',
    meta: {
      class: {
        th: 'text-right',
        td: 'text-right'
      }
    },
    cell: ({ row }) => h('span', { class: 'tabular-nums' }, formatAmount(row.original.amount))
  },
  {
    accessorKey: 'note',
    header: 'Note',
    cell: ({ row }) => row.original.note || h('span', { class: 'text-muted' }, '-')
  }
]
</script>

<template>
  <UCard :ui="{ header: 'p-4!', body: 'p-0 sm:p-0' }">
    <template v-if="account" #header>
      <p class="text-sm font-medium text-highlighted">
        Transfers
      </p>
    </template>

    <UTable
      :data="data"
      :columns="columns"
      :loading="loading"
      :ui="tableUi()"
      sticky
    >
      <template #empty>
        <div class="flex items-center justify-center py-10 text-sm text-muted">
          No transfers
        </div>
      </template>
    </UTable>
  </UCard>
</template>

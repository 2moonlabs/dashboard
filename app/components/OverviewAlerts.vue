<script setup lang="ts">
import { accountPath, accountRefLabel, missingAccounts, type LatestAccountBalances } from '~/types/accounts'
import type { StrategyWithAccounts } from '~/types/strategies'

const props = defineProps<{
  accounts: LatestAccountBalances
  strategies: StrategyWithAccounts[]
}>()

// Snapshots come every 10 minutes; the slowest strategies rarely go longer without an order.
const maxSnapshotMinutes = 20
const maxOrderHours = 6

const minutes = (from: string, to: number) => (to - Date.parse(from)) / (60 * 1000)

const alerts = computed(() => {
  const { snapshotTs, balances } = props.accounts
  const stopped = snapshotTs && minutes(snapshotTs, Date.now()) > maxSnapshotMinutes

  // Up to the snapshot, so that missing snapshots do not make every strategy look silent.
  // A strategy that never had an order counts from its first snapshot.
  // The collector records orders per account, so strategies that share one share its orders.
  const silent = props.strategies.filter(({ snapshot, first_snapshot_ts }) => {
    const since = snapshot?.last_order_placed_at ?? first_snapshot_ts

    return snapshot && since && minutes(since, Date.parse(snapshot.snapshot_ts)) > maxOrderHours * 60
  })

  return [
    {
      label: 'No new snapshot since',
      links: stopped ? [{ text: `${utcTime(snapshotTs)} UTC`, to: '/accounts' }] : []
    },
    {
      label: 'Missing account data:',
      links: missingAccounts(balances).map(account => ({ text: accountRefLabel(account), to: accountPath(account) }))
    },
    {
      label: `No order for over ${maxOrderHours} hours:`,
      links: silent.length
        ? [{ text: silent.map(({ id, strategy_name }) => `${strategy_name} #${id}`).join(', '), to: '/strategies' }]
        : []
    }
  ].filter(({ links }) => links.length)
})
</script>

<template>
  <UAlert
    v-if="alerts.length"
    color="warning"
    variant="soft"
    icon="i-lucide-triangle-alert"
    :ui="{ icon: 'size-4' }"
  >
    <template #description>
      <p
        v-for="{ label, links } in alerts"
        :key="label"
        class="text-xs text-muted"
      >
        {{ label }}
        <template v-for="({ text, to }, i) in links" :key="text">
          <NuxtLink :to="to" class="text-highlighted">{{ text }}</NuxtLink>{{ i < links.length - 1 ? ', ' : '' }}
        </template>
      </p>
    </template>
  </UAlert>
</template>

<script setup lang="ts">
import { uniqueSortedConnectors, type AccountBalance } from '~/types/accounts'

const props = defineProps<{
  balances: AccountBalance[]
}>()

const maxAssets = 10
const selectedConnectors = ref<string[]>([])
const showAll = ref(false)
const connectorOptions = computed(() => uniqueSortedConnectors(props.balances.map(account => account.connector)))

const accounts = computed(() => props.balances.filter(account => matchesFilter(selectedConnectors.value, account.connector)))

// Failed in the latest run: NAV counts them at their last known total, but there are no assets to show.
const missing = computed(() => accounts.value.filter(account => account.snapshot_ts && account.total === null).length)

// The largest assets, then the rest as one row that opens to list them too.
const rows = computed(() => {
  const values = new Map<string, number>()

  for (const account of accounts.value) {
    for (const { asset, value } of account.assets) values.set(asset, (values.get(asset) ?? 0) + value)
  }

  const assets = [...values].sort(([, a], [, b]) => b - a)
  const rest = assets.splice(maxAssets)
  if (rest.length) assets.push([`Other (${rest.length})`, rest.reduce((sum, [, value]) => sum + value, 0)])

  const total = assets.reduce((sum, [, value]) => sum + value, 0)
  const largest = Math.max(...assets.map(([, value]) => value))

  return [...assets, ...(showAll.value ? rest : [])].map(([asset, value]) => ({
    asset,
    value,
    // A loss can take an asset below zero, and the total with it.
    share: total > 0 ? value / total : null,
    width: value > 0 ? `${value / largest * 100}%` : '0'
  }))
})
</script>

<template>
  <UCard :ui="{ header: 'p-4!', body: 'p-4!' }">
    <template #header>
      <div class="flex flex-wrap items-center justify-between gap-3">
        <p class="text-sm font-medium text-highlighted">
          Allocation
          <span
            v-if="missing"
            class="ml-2 font-normal text-stale"
          >Missing accounts: {{ missing }}</span>
        </p>
        <AppFilterSelect
          v-model="selectedConnectors"
          :items="connectorOptions"
          placeholder="All connectors"
          class="w-full sm:w-36"
        />
      </div>
    </template>

    <ul class="space-y-2.5 text-xs tabular-nums">
      <li
        v-for="(row, i) in rows"
        :key="row.asset"
        class="relative grid grid-cols-[5.5rem_minmax(0,1fr)_4rem_5rem] items-center gap-3"
      >
        <!-- The overlay makes the whole row clickable. -->
        <button
          v-if="i === maxAssets"
          type="button"
          class="flex items-center gap-1 text-highlighted after:absolute after:inset-x-0 after:-inset-y-1"
          :aria-expanded="showAll"
          @click="showAll = !showAll"
        >
          {{ row.asset }}
          <UIcon
            :name="showAll ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'"
            class="size-3.5 shrink-0 text-muted"
          />
        </button>
        <span
          v-else
          class="text-highlighted"
          :class="{ 'pl-3': i > maxAssets }"
        >{{ row.asset }}</span>
        <span
          class="h-2 rounded bg-info"
          :style="{ width: row.width }"
        />
        <span class="text-right text-highlighted">{{ signedReturn(row.share, '%').text }}</span>
        <span class="text-right text-muted">{{ signedAmount(row.value).text }}</span>
      </li>
    </ul>
  </UCard>
</template>

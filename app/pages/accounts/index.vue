<script setup lang="ts">
import { matchesAccountFilter, noAccountFilter } from '~/types/accounts'

// These outlive the page, for the way back from an account.
const filter = useState('accounts-filter', noAccountFilter)
const showSmallBalances = useState('accounts-small-balances', () => false)

const {
  data: accountBalances,
  status,
  error,
  refresh: refreshBalances
} = await useLatestAccountBalances()

const loading = computed(() => status.value === 'pending')
const balances = computed(() => accountBalances.value?.balances ?? [])
const snapshotTs = computed(() => accountBalances.value?.snapshotTs ?? null)

const filteredBalances = computed(() => {
  return balances.value.flatMap((account) => {
    if (!matchesAccountFilter(filter.value, account)) return []
    if (!showSmallBalances.value && account.total !== null && account.total < 1) return []

    return [{
      ...account,
      assets: showSmallBalances.value
        ? account.assets
        : account.assets.filter(asset => asset.value >= 1)
    }]
  })
})

const summary = computed(() =>
  `${snapshotLabel(snapshotTs.value)} · Showing ${filteredBalances.value.length} of ${balances.value.length} accounts`
)
</script>

<template>
  <AppPage
    title="Accounts"
    :description="summary"
  >
    <template #actions>
      <AppRefreshButton
        :loading="loading"
        @refresh="refreshBalances"
      />
    </template>

    <template #toolbar>
      <AccountFilters v-model="filter" :accounts="balances" />
    </template>

    <template #toggles>
      <UCheckbox
        v-model="showSmallBalances"
        label="Show small balances"
        size="sm"
        class="items-center"
      />
    </template>

    <template #default>
      <div class="space-y-4">
        <UAlert
          v-if="error"
          color="error"
          variant="soft"
          icon="i-lucide-triangle-alert"
          title="Failed to load account balances"
          :description="String((error as Error)?.message ?? error)"
        />

        <ClientOnly>
          <AccountsTable
            :data="filteredBalances"
            :loading="loading"
          />

          <template #fallback>
            <UCard :ui="{ body: 'p-0 sm:p-0' }">
              <div class="flex items-center justify-center py-10 text-sm text-muted">
                Loading account balances
              </div>
            </UCard>
          </template>
        </ClientOnly>
      </div>
    </template>
  </AppPage>
</template>

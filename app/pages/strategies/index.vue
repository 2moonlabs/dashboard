<script setup lang="ts">
import { z } from 'zod'
import type { FormSubmitEvent } from '@nuxt/ui'
import { accountRefLabel, uniqueSortedConnectors, type AccountRef } from '~/types/accounts'
import { normalizeStrategyTags, type StrategyPeriod, type StrategyWithAccounts } from '~/types/strategies'

const toast = useToast()
const modalOpen = ref(false)
const saving = ref(false)
// The strategy in the form, or none while adding one.
const editing = ref<StrategyWithAccounts>()
// These outlive the page, for the way back from a strategy.
const includeInactiveStrategies = useState('strategies-inactive', () => false)
const includeThisQuarter = useState('strategies-quarter', () => false)
const includeThisYear = useState('strategies-year', () => false)
const selectedConnectors = useState<string[]>('strategies-connectors', () => [])
const selectedUsers = useState<string[]>('strategies-users', () => [])
const selectedTags = useState<string[]>('strategies-tags', () => [])
// The returns need the daily totals as far back as the longest period shown.
const longestPeriod = computed<StrategyPeriod>(() =>
  includeThisYear.value ? 'this_year' : includeThisQuarter.value ? 'this_quarter' : 'this_month'
)

const {
  data: accounts,
  status: accountsStatus,
  error: accountsError,
  refresh: refreshAccounts
} = await useAccounts()
const {
  data: strategies,
  status: strategiesStatus,
  error: strategiesError,
  refresh: refreshStrategies
} = await useStrategies('strategies', longestPeriod)

const saveStrategy = useSaveStrategy()

const loadingStrategies = computed(() => strategiesStatus.value === 'pending')
const refreshing = computed(() => accountsStatus.value === 'pending' || strategiesStatus.value === 'pending')
const fetchError = computed(() => accountsError.value || strategiesError.value)
const hasAccounts = computed(() => Boolean(accounts.value?.length))
const statusFilteredStrategies = computed(() =>
  (strategies.value ?? []).filter(strategy => includeInactiveStrategies.value || strategy.active)
)
const connectorOptions = computed(() => uniqueSortedConnectors(
  statusFilteredStrategies.value.flatMap(strategy => strategy.accounts.map(account => account.connector))
))
const userOptions = computed(() => [...new Set(
  statusFilteredStrategies.value.flatMap(strategy => strategy.accounts.map(account => account.account_user))
)].sort())
const tagOptions = computed(() => [...new Set(statusFilteredStrategies.value.flatMap(strategy => strategy.tags))].sort())
const filteredStrategies = computed(() => {
  const accountFilterActive = selectedConnectors.value.length > 0 || selectedUsers.value.length > 0

  return statusFilteredStrategies.value.filter((strategy) => {
    const tagMatched = matchesFilter(selectedTags.value, ...strategy.tags)
    // Connector and user must match on the same account, not across two of them.
    const accountMatched = !accountFilterActive || strategy.accounts.some(account =>
      matchesFilter(selectedConnectors.value, account.connector)
      && matchesFilter(selectedUsers.value, account.account_user)
    )

    return tagMatched && accountMatched
  })
})
const snapshotTs = computed(() =>
  (strategies.value ?? []).find(strategy => strategy.snapshot)?.snapshot?.snapshot_ts ?? null
)
const summary = computed(() =>
  `${snapshotLabel(snapshotTs.value)} · Showing ${filteredStrategies.value.length} of ${strategies.value?.length ?? 0} strategies`
)
// Reset covers the dropdowns only; the checkboxes are view toggles the user keeps.
const filtersActive = computed(() =>
  selectedConnectors.value.length > 0
  || selectedUsers.value.length > 0
  || selectedTags.value.length > 0
)

function resetFilters() {
  selectedConnectors.value = []
  selectedUsers.value = []
  selectedTags.value = []
}

const accountOption = (account: AccountRef) => ({ ...account, label: accountRefLabel(account) })
const accountOptions = computed(() => (accounts.value ?? []).map(accountOption))

const schema = z.object({
  strategy_name: z.string().trim().min(1, 'Strategy name is required'),
  active: z.boolean(),
  tags: z.array(z.string()).transform(normalizeStrategyTags),
  accounts: z.array(z.custom<ReturnType<typeof accountOption>>()).min(1, 'At least one account is required'),
  instances: z.array(z.object({
    instance: z.string().trim().min(1, 'Instance is required'),
    label: z.string().trim().min(1, 'Label is required'),
    url: z.string().trim().min(1, 'URL is required')
  }))
})

type StrategyForm = z.output<typeof schema>

const form = reactive<StrategyForm>({ strategy_name: '', active: true, tags: [], accounts: [], instances: [] })

function openModal(strategy?: StrategyWithAccounts) {
  editing.value = strategy
  form.strategy_name = strategy?.strategy_name ?? ''
  form.active = strategy?.active ?? true
  form.tags = [...strategy?.tags ?? []]
  form.accounts = strategy?.accounts.map(accountOption) ?? []
  form.instances = strategy?.instances.map(({ instance, label, url }) => ({ instance, label, url })) ?? []
  modalOpen.value = true
}

// The table names the link after the account type, which the account column leaves out.
function addInstance() {
  form.instances.push({ instance: '', label: form.accounts[0]?.account_type ?? '', url: '' })
}

async function refreshPageData() {
  await Promise.all([
    refreshAccounts(),
    refreshStrategies()
  ])
}

async function onSubmit({ data }: FormSubmitEvent<StrategyForm>) {
  saving.value = true

  try {
    await saveStrategy({
      p_id: editing.value?.id ?? null,
      p_strategy_name: data.strategy_name,
      p_tags: data.tags,
      p_active: data.active,
      p_accounts: data.accounts,
      p_instances: data.instances
    })
    await refreshStrategies()
    modalOpen.value = false
    toast.add({ title: 'Strategy saved', color: 'success' })
  } catch (error) {
    toast.add({
      title: 'Failed to save strategy',
      description: String((error as Error)?.message ?? error),
      color: 'error'
    })
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <AppPage
    title="Strategies"
    :description="summary"
  >
    <template #actions>
      <UButton
        icon="i-lucide-plus"
        label="Add strategy"
        :disabled="!hasAccounts"
        @click="openModal()"
      />
      <AppRefreshButton
        :loading="refreshing"
        @refresh="refreshPageData"
      />
    </template>

    <template #toolbar>
      <AppFilterSelect
        v-model="selectedConnectors"
        :items="connectorOptions"
        placeholder="All connectors"
        class="w-full sm:w-36"
      />
      <AppFilterSelect
        v-model="selectedUsers"
        :items="userOptions"
        placeholder="All users"
        class="w-full sm:w-32"
      />
      <AppFilterSelect
        v-model="selectedTags"
        :items="tagOptions"
        placeholder="All tags"
        class="w-full sm:w-32"
      />
      <UButton
        label="Reset"
        variant="outline"
        color="neutral"
        size="sm"
        :disabled="!filtersActive"
        @click="resetFilters"
      />
    </template>

    <template #toggles>
      <UCheckbox
        v-model="includeInactiveStrategies"
        label="Include inactive strategies"
        size="sm"
        class="items-center"
      />
      <UCheckbox
        v-model="includeThisQuarter"
        label="Include this quarter"
        size="sm"
        class="items-center"
      />
      <UCheckbox
        v-model="includeThisYear"
        label="Include this year"
        size="sm"
        class="items-center"
      />
    </template>

    <template #default>
      <div class="space-y-4">
        <UAlert
          v-if="fetchError"
          color="error"
          variant="soft"
          icon="i-lucide-triangle-alert"
          title="Failed to load strategies"
          :description="String((fetchError as Error)?.message ?? fetchError)"
        />
        <UAlert
          v-else-if="!hasAccounts"
          color="warning"
          variant="soft"
          icon="i-lucide-info"
          title="No accounts found"
          description="Strategies can only be added after accounts are available from Supabase."
        />

        <StrategiesTable
          :data="filteredStrategies"
          :loading="loadingStrategies"
          :show-quarter="includeThisQuarter"
          :show-year="includeThisYear"
          @edit-strategy="openModal"
        />
      </div>
    </template>
  </AppPage>

  <UModal
    v-model:open="modalOpen"
    :title="editing ? `Edit ${editing.strategy_name}` : 'Add strategy'"
    :ui="{ content: 'max-w-3xl' }"
  >
    <template #body>
      <UForm
        :schema="schema"
        :state="form"
        class="space-y-4"
        @submit="onSubmit"
      >
        <UFormField
          label="Strategy"
          name="strategy_name"
          required
        >
          <UInput
            v-model="form.strategy_name"
            class="w-full"
          />
        </UFormField>

        <UFormField
          label="Status"
          name="active"
        >
          <UCheckbox
            v-model="form.active"
            label="Active"
            class="items-center"
          />
        </UFormField>

        <UFormField
          label="Tags"
          name="tags"
        >
          <UInputTags
            v-model="form.tags"
            add-on-blur
            add-on-paste
            add-on-tab
            delimiter=","
            placeholder="Add tag"
            class="w-full"
          />
        </UFormField>

        <UFormField
          label="Accounts"
          name="accounts"
          required
        >
          <UInputMenu
            v-model="form.accounts"
            :items="accountOptions"
            multiple
            open-on-click
            placeholder="Add account"
            class="w-full"
          />
        </UFormField>

        <div class="space-y-3">
          <div class="flex items-center justify-between gap-3">
            <p class="text-sm font-medium text-highlighted">
              Instances
            </p>
            <UButton
              type="button"
              icon="i-lucide-plus"
              label="Add instance"
              variant="outline"
              color="neutral"
              size="sm"
              :disabled="saving"
              @click="addInstance"
            />
          </div>

          <div
            v-for="(instance, index) in form.instances"
            :key="index"
            class="rounded-lg border border-default p-3"
          >
            <div class="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,0.75fr)_minmax(0,1.5fr)_auto] sm:items-start">
              <UFormField
                label="Instance"
                :name="`instances.${index}.instance`"
                required
              >
                <UInput
                  v-model="instance.instance"
                  class="w-full"
                />
              </UFormField>

              <UFormField
                label="Label"
                :name="`instances.${index}.label`"
                required
              >
                <UInput
                  v-model="instance.label"
                  class="w-full"
                />
              </UFormField>

              <UFormField
                label="URL"
                :name="`instances.${index}.url`"
                required
              >
                <UInput
                  v-model="instance.url"
                  class="w-full"
                />
              </UFormField>

              <UButton
                type="button"
                icon="i-lucide-trash-2"
                aria-label="Remove instance"
                variant="ghost"
                color="neutral"
                class="sm:mt-7"
                :disabled="saving"
                @click="form.instances.splice(index, 1)"
              />
            </div>
          </div>
        </div>

        <div class="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-end">
          <UButton
            type="button"
            variant="outline"
            color="neutral"
            label="Cancel"
            :disabled="saving"
            @click="modalOpen = false"
          />
          <UButton
            type="submit"
            :label="editing ? 'Save' : 'Add strategy'"
            :loading="saving"
          />
        </div>
      </UForm>
    </template>
  </UModal>
</template>

<script setup lang="ts">
import { noAccountFilter, type AccountFilter, type AccountRef } from '~/types/accounts'

const props = defineProps<{
  accounts: AccountRef[]
}>()

const model = defineModel<AccountFilter>({ required: true })

function options(field: keyof AccountRef) {
  return [...new Set(props.accounts.map(account => account[field]))].sort()
}

const connectorOptions = computed(() => options('connector'))
const userOptions = computed(() => options('account_user'))
const typeOptions = computed(() => options('account_type'))
const active = computed(() => Object.values(model.value).some(selected => selected.length > 0))
</script>

<template>
  <AppFilterSelect
    v-model="model.connectors"
    :items="connectorOptions"
    placeholder="All connectors"
    class="w-full sm:w-36"
  />
  <AppFilterSelect
    v-model="model.users"
    :items="userOptions"
    placeholder="All users"
    class="w-full sm:w-32"
  />
  <AppFilterSelect
    v-model="model.types"
    :items="typeOptions"
    placeholder="All types"
    class="w-full sm:w-32"
  />
  <!-- Covers the dropdowns only; the checkboxes of a page are view toggles the user keeps. -->
  <UButton
    label="Reset"
    variant="outline"
    color="neutral"
    size="sm"
    :disabled="!active"
    @click="model = noAccountFilter()"
  />
</template>

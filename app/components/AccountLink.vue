<script setup lang="ts">
import { accountPath, connectorStyle, type AccountRef } from '~/types/accounts'

defineProps<{
  account: AccountRef
  hideType?: boolean
}>()
</script>

<template>
  <!-- Like the other links in the tables, it gets no hover styling. -->
  <NuxtLink :to="accountPath(account)">
    <span :style="connectorStyle(account.connector)">{{ account.connector }}</span> / {{ account.account_user }} / {{ account.account_name }}<template v-if="!hideType"> / {{ account.account_type }}</template>
  </NuxtLink>
</template>

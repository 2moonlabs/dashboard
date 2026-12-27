<script setup lang="ts">
import { accountPath, accountRefLabel, type AccountRef } from '~/types/accounts'

defineProps<{
  account: AccountRef
}>()
</script>

<template>
  <!-- Like the other links in the tables, it gets no hover styling. -->
  <NuxtLink :to="accountPath(account)">
    <slot>{{ accountRefLabel(account) }}</slot>
  </NuxtLink>
</template>

<script setup lang="ts">
const open = defineModel<boolean>({ required: true })
</script>

<template>
  <!-- The overlay makes the whole row clickable, so the row has to be positioned. -->
  <button
    type="button"
    class="flex items-center gap-1 text-highlighted after:absolute after:inset-x-0 after:-inset-y-1"
    :aria-expanded="open"
    @click="open = !open"
  >
    <slot />
    <UIcon
      :name="open ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'"
      class="size-3.5 shrink-0 text-muted"
    />
  </button>
</template>

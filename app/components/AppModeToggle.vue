<script setup lang="ts" generic="T extends string">
defineProps<{
  items: { label: string, value: T }[]
}>()

const model = defineModel<T>({ required: true })
</script>

<template>
  <div class="flex w-fit shrink-0 rounded-md border border-default p-0.5">
    <button
      v-for="item in items"
      :key="item.value"
      type="button"
      class="rounded px-2 py-1 text-sm font-medium transition"
      :class="model === item.value ? 'bg-primary/12 text-primary' : 'text-muted hover:text-highlighted'"
      :aria-pressed="model === item.value"
      @click="model = item.value"
    >
      {{ item.label }}
    </button>
  </div>
</template>

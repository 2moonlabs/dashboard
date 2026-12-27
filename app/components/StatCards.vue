<script setup lang="ts">
defineProps<{
  cards: {
    label: string
    value: string
    valueClass: string
    // A second figure in its own colour, before the note.
    detail?: { sign: number, text: string }
    note: string
  }[]
}>()
</script>

<template>
  <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
    <UCard
      v-for="card in cards"
      :key="card.label"
      :ui="{ body: 'p-4! tabular-nums' }"
    >
      <p class="text-xs font-medium uppercase tracking-wider text-muted">
        {{ card.label }}
      </p>
      <p
        class="mt-1 text-xl font-semibold"
        :class="card.valueClass"
      >
        {{ card.value }}
      </p>
      <p class="mt-1 text-xs text-muted">
        <template v-if="card.detail">
          <span :class="signClass(card.detail.sign)">{{ withPlus(card.detail) }}</span> ·
        </template>
        {{ card.note }}
      </p>
    </UCard>
  </div>
</template>

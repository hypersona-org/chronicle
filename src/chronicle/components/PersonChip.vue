<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{ name: string, off?: boolean }>()
const initial = computed(() => props.name.trim().charAt(0).toUpperCase())
</script>

<template>
  <span class="c-chip" :class="{ 'is-off': off }"><span class="c-avatar" aria-hidden="true">{{ initial }}</span>{{ name }}</span>
</template>

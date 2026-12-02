<script setup lang="ts">
import type { Journal } from '../journal'
import type { Place } from '../month'
import { counted } from '../month'
import PhotoImg from './PhotoImg.vue'

// One place on a map, drawn or street: the newest photo taken there, or a dot, and its name.
defineProps<{ journal: Journal, place: Place, size: number, selected?: boolean }>()
const emit = defineEmits<{ select: [name: string] }>()
</script>

<template>
  <button
    type="button"
    class="c-pin"
    :class="{ 'is-selected': selected }"
    :aria-label="`${place.name}, ${counted(place.entries.length, 'entry', 'entries')}`"
    @click="emit('select', place.name)"
  >
    <span class="c-pin-photo" :style="{ width: `${size}px`, height: `${size}px` }">
      <PhotoImg v-if="place.photo" :journal="journal" :iri="place.photo" />
      <span v-else class="c-pin-dot" />
    </span>
    <span class="c-pin-name">{{ place.name }} <span class="c-faint">{{ place.entries.length }}</span></span>
  </button>
</template>

<style scoped>
.c-pin { position: absolute; z-index: 1; display: grid; justify-items: center; gap: 6px; padding: 0; border: 0; background: none; transform: translate(-50%, -32px); pointer-events: auto; }
.c-pin-photo { display: block; overflow: hidden; border: 3px solid #fff; border-radius: 50%; background: var(--c-accent-soft); box-shadow: 0 2px 6px rgb(0 0 0 / 18%); }
.c-pin.is-selected .c-pin-photo { border-color: var(--c-accent); }
.c-pin-dot { display: block; width: 100%; height: 100%; background: radial-gradient(circle, var(--c-accent) 0 30%, var(--c-accent-soft) 31%); }
.c-pin-name { padding: 4px 10px; border-radius: 8px; background: var(--c-card); color: var(--c-ink); font-size: 12px; font-weight: 600; white-space: nowrap; box-shadow: 0 1px 3px rgb(0 0 0 / 8%); }
</style>

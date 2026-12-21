<script setup lang="ts">
import type { Component } from 'vue'
import { computed, inject, onMounted, ref, shallowRef } from 'vue'
import type { Journal } from '../journal'
import { MAP_STYLE, streetMapPossible } from '../map'
import type { Place } from '../month'
import { layout } from '../month'
import CIcon from './CIcon.vue'
import PlacePin from './PlacePin.vue'

// The places of the journal on a map. With a map style in `/config.json`, a street map (MapLibre, loaded only here);
// without one, offline, without WebGL or when the street map fails, a drawing: the river, parks and roads behind the
// pins are then not a street map. Each pin sits where the entries written there say. Nothing here comes from tracking.
const props = defineProps<{ journal: Journal, places: Place[], label: string, selected?: string, compact?: boolean }>()
const emit = defineEmits<{ select: [name: string] }>()

const mapStyle = inject(MAP_STYLE, undefined)
const positions = computed(() => layout(props.places))
const pinned = computed(() => props.places.filter(place => positions.value.has(place)))
const unplaced = computed(() => props.places.filter(place => !positions.value.has(place)))
const biggest = computed(() => Math.max(1, ...props.places.map(place => place.entries.length)))

const street = shallowRef<Component>()
const failed = ref(false)
const tryStreet = streetMapPossible(mapStyle)
/** The street map while it can, the drawing otherwise. A blank map while the street map's code loads. */
const shows = computed<'street' | 'loading' | 'drawing'>(() => {
  if (!tryStreet || failed.value || pinned.value.length === 0) return 'drawing'
  return street.value ? 'street' : 'loading'
})

onMounted(() => {
  if (!tryStreet) return
  import('./StreetMap.vue').then(
    (module) => { street.value = module.default },
    () => { failed.value = true },
  )
})

function size(place: Place): number {
  return place.entries.length >= biggest.value * 0.75 ? 64 : 48
}

function style(place: Place) {
  const at = positions.value.get(place)!
  // Room at the top for the map's own label, and at the bottom for the name under the last pin.
  return { left: `${at.x * 100}%`, top: `calc(56px + (100% - 112px) * ${at.y})` }
}
</script>

<template>
  <section class="c-map" :class="{ 'is-compact': compact, 'is-street': shows === 'street' }" :aria-label="label">
    <component
      :is="street"
      v-if="shows === 'street'"
      :journal="journal"
      :places="pinned"
      :map-style="mapStyle"
      :selected="selected"
      :size="size"
      @select="emit('select', $event)"
      @failed="failed = true"
    />
    <template v-else-if="shows === 'drawing'">
      <svg class="c-map-drawing" viewBox="0 0 520 764" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <rect width="520" height="764" fill="var(--c-land)" />
        <ellipse cx="70" cy="520" rx="130" ry="100" fill="var(--c-park)" />
        <ellipse cx="420" cy="160" rx="90" ry="70" fill="var(--c-park)" />
        <ellipse cx="240" cy="685" rx="60" ry="45" fill="var(--c-park)" />
        <path d="M-10 40C90 20 170 70 230 110s160 40 300 80" fill="none" stroke="var(--c-water)" stroke-width="22" stroke-linecap="round" />
        <path d="M0 30L520 0M0 52L520 6M40 0L0 764M70 0L30 764M20 764L520 760" fill="none" stroke="#fff" stroke-width="5" />
      </svg>
      <PlacePin
        v-for="place in pinned"
        :key="place.name"
        :journal="journal"
        :place="place"
        :size="size(place)"
        :selected="place.name === selected"
        :style="style(place)"
        @select="emit('select', $event)"
      />
    </template>
    <div class="c-map-label"><CIcon name="places" :size="14" /> {{ label }} <span class="c-faint">{{ places.length }}</span></div>
    <p v-if="unplaced.length" class="c-map-note">Not on the map yet: {{ unplaced.map(p => p.name).join(', ') }}</p>
  </section>
</template>

<style scoped>
.c-map { position: relative; min-height: 420px; overflow: hidden; border: 1px solid var(--c-line); border-radius: 20px; background: var(--c-land); }
.c-map-drawing { position: absolute; inset: 0; width: 100%; height: 100%; }
.c-map-label { position: absolute; top: 16px; left: 16px; z-index: 2; display: inline-flex; align-items: center; gap: 8px; height: 32px; padding: 0 12px; border-radius: 10px; background: var(--c-card); color: var(--c-ink); font-size: 14px; font-weight: 600; box-shadow: 0 1px 3px rgb(0 0 0 / 8%); }
.c-map-label :deep(.c-icon) { color: var(--c-accent); }
.c-map-note { position: absolute; right: 16px; bottom: 16px; left: 16px; z-index: 2; width: fit-content; max-width: calc(100% - 32px); margin: 0; padding: 8px 12px; border-radius: 10px; background: var(--c-card); color: var(--c-text); font-size: 13px; }
/* The street map's credit sits bottom right: the note keeps clear of it. */
.c-map.is-street .c-map-note { right: auto; max-width: calc(100% - 80px); }
.c-map.is-compact { min-height: 380px; border-radius: 0; border: 0; }
.c-map.is-compact .c-map-note { display: none; }
</style>

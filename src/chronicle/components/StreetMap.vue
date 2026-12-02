<script setup lang="ts">
import type { Map as MapLibreMap } from 'maplibre-gl'
import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { Journal } from '../journal'
import type { Place } from '../month'
import { spread } from '../month'
import { openStreetMap, showPlaces } from '../street-map'
import PlacePin from './PlacePin.vue'

// The places on a street map, from the style in `/config.json`. Loaded only when a map is shown. The pins are the same
// as on the drawn map, placed over the map where each position is. `failed`: the map could not load, show the drawing.
const props = defineProps<{ journal: Journal, places: Place[], mapStyle: string, selected?: string, size: (place: Place) => number }>()
const emit = defineEmits<{ select: [name: string], failed: [] }>()

const element = ref<HTMLElement>()
const at = shallowRef(new Map<Place, { x: number, y: number }>())
let map: MapLibreMap | undefined
/** How close two pins may come, centre to centre, before they are pushed apart. */
const PIN_GAP_PX = 96

function project() {
  if (!map) return
  const next = new Map<Place, { x: number, y: number }>()
  for (const place of props.places) {
    if (!place.geo) continue
    const point = map.project([place.geo.lon, place.geo.lat])
    next.set(place, { x: point.x, y: point.y })
  }
  // As on the drawn map, pins that would cover each other are pushed apart, here by pixels on the screen.
  spread([...next.values()], PIN_GAP_PX, Number.NEGATIVE_INFINITY)
  at.value = next
}

onMounted(() => {
  try {
    map = openStreetMap(element.value!, props.mapStyle, () => emit('failed'))
  }
  catch {
    emit('failed')
    return
  }
  map.on('move', project)
  map.on('resize', project)
  map.on('load', project)
  showPlaces(map, props.places)
  project()
})

watch(() => props.places, () => {
  if (map) showPlaces(map, props.places)
  project()
})

onBeforeUnmount(() => {
  map?.remove()
  map = undefined
})
</script>

<template>
  <div ref="element" class="c-street" />
  <div class="c-street-pins">
    <PlacePin
      v-for="[place, point] in at"
      :key="place.name"
      :journal="journal"
      :place="place"
      :size="size(place)"
      :selected="place.name === selected"
      :style="{ left: `${point.x}px`, top: `${point.y}px` }"
      @select="emit('select', $event)"
    />
  </div>
</template>

<style scoped>
.c-street { position: absolute; inset: 0; }
.c-street-pins { position: absolute; inset: 0; z-index: 1; overflow: hidden; pointer-events: none; }
</style>

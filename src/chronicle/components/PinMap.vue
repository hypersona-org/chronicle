<script setup lang="ts">
import type { Map as MapLibreMap } from 'maplibre-gl'
import { Marker } from 'maplibre-gl'
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { parseGeo } from '../entry-text'
import { FIRST_VIEW, formatGeo } from '../map'
import type { Place } from '../month'
import { openStreetMap, showPlaces } from '../street-map'

// The editor's map: tap where you were to drop a pin, drag it to move it. The position is written as "lat, lon", as the
// entry's position field takes it. No address search: nothing the person types leaves for a geocoding service.
const props = defineProps<{ mapStyle: string, places: Place[] }>()
const geo = defineModel<string>({ required: true })
const emit = defineEmits<{ failed: [] }>()

const element = ref<HTMLElement>()
let map: MapLibreMap | undefined
let marker: Marker | undefined

function put(lat: number, lon: number) {
  if (!map) return
  if (!marker) {
    // MapLibre places the element with its transform, so the drawn pin is a child that can turn on its own.
    const dot = document.createElement('span')
    dot.className = 'c-drop-pin'
    dot.append(Object.assign(document.createElement('span'), { className: 'c-drop-pin-head' }))
    marker = new Marker({ element: dot, draggable: true, anchor: 'bottom' }).setLngLat([lon, lat]).addTo(map)
    marker.on('dragend', () => {
      const at = marker!.getLngLat()
      geo.value = formatGeo(at.lat, at.lng)
    })
  }
  else marker.setLngLat([lon, lat])
}

onMounted(() => {
  try {
    map = openStreetMap(element.value!, props.mapStyle, () => emit('failed'))
  }
  catch {
    emit('failed')
    return
  }
  const start = parseGeo(geo.value)
  if (start) map.jumpTo({ center: [start.lon, start.lat], zoom: 15 })
  else if (props.places.some(place => place.geo)) showPlaces(map, props.places, 14)
  else map.jumpTo(FIRST_VIEW)
  if (start) put(start.lat, start.lon)
  map.on('click', (event) => {
    geo.value = formatGeo(event.lngLat.lat, event.lngLat.lng)
  })
})

// Typed in the field, or cleared: the pin follows.
watch(geo, (value) => {
  const at = parseGeo(value)
  if (at) {
    put(at.lat, at.lon)
    // A place picked from the search can be anywhere: bring it into view, close in.
    if (map && !map.getBounds().contains([at.lon, at.lat])) map.jumpTo({ center: [at.lon, at.lat], zoom: 15 })
  }
  else {
    marker?.remove()
    marker = undefined
  }
})

onBeforeUnmount(() => {
  map?.remove()
  map = undefined
})
</script>

<template>
  <div class="c-pin-map">
    <div ref="element" class="c-pin-map-canvas" />
    <p class="c-pin-map-hint">{{ geo.trim() ? 'Drag the pin if you were somewhere else' : 'Tap the map where you were' }}</p>
  </div>
</template>

<style scoped>
.c-pin-map { position: relative; height: 150px; overflow: hidden; border: 1px solid var(--c-line); border-radius: 12px; background: var(--c-land); }
.c-pin-map-canvas { position: absolute; inset: 0; }
.c-pin-map-hint { position: absolute; bottom: 10px; left: 10px; z-index: 2; margin: 0; padding: 4px 10px; border-radius: 999px; background: rgb(255 255 255 / 90%); color: var(--c-muted); font-size: 12px; font-weight: 400; pointer-events: none; }
@media (max-width: 760px) { .c-pin-map { height: 120px; } }
.c-pin-map :deep(.c-drop-pin) { display: block; width: 28px; height: 32px; cursor: grab; }
.c-pin-map :deep(.c-drop-pin-head) { display: block; width: 24px; height: 24px; margin: 0 auto; border: 3px solid #fff; border-radius: 50% 50% 50% 0; background: var(--c-accent); box-shadow: 0 2px 6px rgb(0 0 0 / 25%); transform: rotate(-45deg); }
</style>

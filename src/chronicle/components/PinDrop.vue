<script setup lang="ts">
import type { Component } from 'vue'
import { computed, inject, shallowRef, watch } from 'vue'
import type { Journal } from '../journal'
import { MAP_STYLE, streetMapPossible } from '../map'
import { places } from '../month'

// The editor's map under the Where field (Figma v68): shown once the entry has a position, or when the person asks to
// drop a pin. A tap drops the pin, a drag moves it. Shown only when a street map can load; its code loads when shown.
const props = defineProps<{ journal: Journal, open: boolean }>()
const geo = defineModel<string>({ required: true })

const mapStyle = inject(MAP_STYLE, undefined)
const possible = streetMapPossible(mapStyle)
const failed = shallowRef(false)
const PinMap = shallowRef<Component>()
const known = computed(() => places(props.journal.state.entries))

watch(() => props.open && possible, (show) => {
  if (!show || PinMap.value) return
  import('./PinMap.vue').then(
    (module) => { PinMap.value = module.default },
    () => { failed.value = true },
  )
}, { immediate: true })
</script>

<template>
  <div v-if="possible && open" class="c-pin-drop">
    <p v-if="failed" class="c-muted c-pin-failed">The map could not load. The place you picked keeps its position.</p>
    <component :is="PinMap" v-else-if="PinMap" v-model="geo" :map-style="mapStyle" :places="known" @failed="failed = true" />
  </div>
</template>

<style scoped>
.c-pin-failed { margin: 0; font-size: 13px; }
</style>

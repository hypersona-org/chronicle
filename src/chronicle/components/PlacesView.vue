<script setup lang="ts">
import { computed } from 'vue'
import type { Journal } from '../journal'
import { dayOfMonth, isDay, monthName, parseDay, places, weekdayShort } from '../month'
import PhotoImg from './PhotoImg.vue'
import PlacesMap from './PlacesMap.vue'

const props = defineProps<{ journal: Journal }>()
const emit = defineEmits<{ open: [entry: string] }>()
const selected = defineModel<string | undefined>('selected')

const all = computed(() => places(props.journal.state.entries))
const place = computed(() => all.value.find(p => p.name === selected.value) ?? all.value[0])
const photos = computed(() => place.value?.entries.flatMap(e => e.body.photos).slice(0, 4) ?? [])

function names(about: string[]): string {
  const found = about.map(link => props.journal.person(link)?.name.split(' ')[0]).filter(Boolean)
  return found.length ? `With ${found.join(' and ')}` : ''
}
</script>

<template>
  <div class="c-places">
    <PlacesMap class="c-places-map" :journal="journal" :places="all" label="Places" :selected="place?.name" @select="selected = $event" />
    <section v-if="place" class="c-place-sheet" aria-live="polite">
      <span class="c-eyebrow">{{ place.entries.length }} {{ place.entries.length === 1 ? 'entry' : 'entries' }}<template v-if="isDay(place.since)"> · since {{ monthName(parseDay(place.since).getMonth() + 1) }}</template></span>
      <h1 class="c-title c-place-name">{{ place.name }}</h1>
      <div v-if="photos.length" class="c-place-photos">
        <div v-for="photo in photos" :key="photo.iri" class="c-photo-frame"><PhotoImg :journal="journal" :iri="photo.iri" :alt="photo.caption" /></div>
      </div>
      <button v-for="entry in place.entries.slice(0, 6)" :key="entry.iri" type="button" class="c-place-row" @click="emit('open', entry.iri)">
        <span class="c-place-date"><span class="c-eyebrow">{{ weekdayShort(entry.day) }}</span><span class="c-title">{{ dayOfMonth(entry.day) }}</span></span>
        <span><span class="c-title c-place-title">{{ entry.title || 'Untitled entry' }}</span><span class="c-muted">{{ [names(entry.about), entry.body.photos.length ? `${entry.body.photos.length} photo${entry.body.photos.length === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · ') }}</span></span>
      </button>
      <p class="c-faint c-place-note">Places come from what you write and the photos you add. Chronicle never tracks where you go.</p>
    </section>
    <p v-else class="c-muted c-place-sheet">Write where you were in an entry, and the place shows here.</p>
  </div>
</template>

<style scoped>
.c-places { display: grid; grid-template-columns: minmax(0, 1fr) 400px; gap: 24px; min-height: calc(100dvh - 68px); }
.c-places-map { min-height: 640px; }
.c-place-sheet { display: grid; align-content: start; gap: 12px; }
.c-place-name { font-size: 44px; line-height: 1.05; }
.c-place-photos { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
.c-place-photos > div { aspect-ratio: 1; }
.c-place-row { all: unset; display: grid; grid-template-columns: 40px 1fr; gap: 12px; cursor: pointer; }
.c-place-row > span:last-child { display: grid; font-size: 13px; }
.c-place-date { display: grid; justify-items: center; }
.c-place-date .c-eyebrow { font-size: 10px; }
.c-place-date .c-title { font-size: 26px; line-height: 1; }
.c-place-title { font-size: 20px; }
.c-place-note { font-size: 12px; }

@media (max-width: 760px) {
  .c-places { display: block; margin: -20px -16px 0; }
  .c-places-map { min-height: 460px; border-radius: 0; border: 0; }
  .c-places-map :deep(.c-map-note) { display: none; }
  .c-place-sheet { position: relative; margin-top: -24px; padding: 20px; border-radius: 24px 24px 0 0; background: var(--c-card); }
  .c-place-name { font-size: 34px; }
}
</style>

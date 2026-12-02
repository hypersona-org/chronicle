<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import type { WeatherService } from '../weather'
import { WEATHER, describe, lookUpWeather } from '../weather'

// The entry's weather (Figma v68 sheet 517:9684). With Open-Meteo set, it fills in once the entry has a position and
// a time, and again when either changes, unless the person wrote their own words: those are never replaced. Without
// a service, offline, or for a day no service covers, the person writes it, as before.
const props = defineProps<{
  /** The entry's position, when it has one. */
  at?: { lat: number, lon: number }
  day: string
  time?: string
  today: string
  /** The place, for "Weather at Patershol at 08:11". */
  place?: string
  /** For tests: the network, whether the device is online, and the pause before a lookup. */
  fetch?: typeof fetch
  online?: () => boolean
  pause?: number
}>()
const weather = defineModel<string>({ required: true })
/** `open-meteo` while the weather is the one looked up; undefined once they are the person's words. */
const from = defineModel<'open-meteo' | undefined>('from')

const service = inject<WeatherService | undefined>(WEATHER, undefined)
type Lookup = 'idle' | 'looking' | 'none' | 'failed'
const lookup = ref<Lookup>('idle')
/** True while the person writes the weather themselves. */
const writing = ref(false)
const input = ref<HTMLInputElement>()
let running: AbortController | undefined
let timer: ReturnType<typeof setTimeout> | undefined

const degrees = computed(() => /^[-−+]?\d+(?:[.,]\d+)?°/u.exec(weather.value)?.[0])
const words = computed(() => {
  const rest = weather.value.slice(degrees.value?.length ?? 0).replace(/^[\s,]*(?:and\s+)?/u, '').trim()
  return rest ? rest.charAt(0).toUpperCase() + rest.slice(1) : ''
})
/** The day and time the weather on screen was looked up for. A change of day or time looks it up again; until that
    answer is in, and when it fails, the strip names the hour the weather is really for. */
const shownFor = ref({ day: props.day, time: props.time, at: props.at })
const stale = computed(() => shownFor.value.day !== props.day || shownFor.value.time !== props.time
  || shownFor.value.at?.lat !== props.at?.lat || shownFor.value.at?.lon !== props.at?.lon)
const where = computed(() => [
  props.place?.trim() ? `at ${props.place.trim()}` : '',
  shownFor.value.day !== props.day ? `on ${shownFor.value.day}` : '',
  shownFor.value.time ? `at ${shownFor.value.time}` : '',
].filter(Boolean).join(' '))

/** What the strip shows. */
const view = computed(() => {
  if (!service || writing.value) return 'write'
  if (lookup.value === 'looking' && from.value === 'open-meteo') return 'looking'
  if (weather.value.trim() !== '') return from.value === 'open-meteo' ? 'filled' : 'yours'
  if (lookup.value === 'looking') return 'looking'
  if (!props.at) return 'waiting'
  return 'write'
})

async function look(force = false) {
  if (!service || !props.at) return
  if (!force && weather.value.trim() !== '' && from.value !== 'open-meteo') return
  if (props.online && !props.online()) {
    lookup.value = 'failed'
    return
  }
  running?.abort()
  const controller = new AbortController()
  running = controller
  lookup.value = 'looking'
  const asked = { day: props.day, time: props.time, at: props.at }
  try {
    const found = await lookUpWeather(service, asked.at, asked.day, asked.time, props.today, { fetch: props.fetch, signal: controller.signal })
    if (controller.signal.aborted) return
    if (found) {
      weather.value = describe(found)
      from.value = 'open-meteo'
      shownFor.value = asked
      writing.value = false
      lookup.value = 'idle'
    }
    else {
      // No weather for that day: a looked-up weather of another day or place would be wrong now.
      if (from.value === 'open-meteo') {
        weather.value = ''
        from.value = undefined
      }
      lookup.value = 'none'
    }
  }
  catch {
    if (!controller.signal.aborted) lookup.value = 'failed'
  }
}

watch(() => [props.at?.lat, props.at?.lon, props.day, props.time], () => {
  clearTimeout(timer)
  timer = setTimeout(() => { void look() }, props.pause ?? 500)
}, { immediate: weather.value.trim() === '' })

onBeforeUnmount(() => {
  clearTimeout(timer)
  running?.abort()
})

async function write() {
  running?.abort()
  lookup.value = 'idle'
  writing.value = true
  await nextTick()
  input.value?.focus()
}

function typed(event: Event) {
  weather.value = (event.target as HTMLInputElement).value
  from.value = undefined
}

function done() {
  if (service) writing.value = false
}
</script>

<template>
  <div class="c-field c-weather-field">
    <template v-if="view === 'write'">
      <label :for="`c-weather-input`">Weather</label>
      <input
        id="c-weather-input"
        ref="input"
        :value="weather"
        class="c-weather-input"
        placeholder="How was the weather?"
        autocomplete="off"
        @input="typed"
        @blur="done"
        @keydown.enter.prevent="done"
      >
      <span v-if="service && !writing && (lookup === 'none' || lookup === 'failed')" class="c-weather-note">No weather to look up for this day. Write your own, if you like.</span>
    </template>
    <button v-else-if="view === 'waiting'" type="button" class="c-wstrip is-waiting" @click="write">
      <span class="c-wstrip-words"><strong>The weather fills in once you say where you were.</strong></span>
    </button>
    <div v-else class="c-wstrip" role="group" aria-label="Weather">
      <span class="c-wstrip-big c-title" aria-hidden="true">{{ view === 'looking' ? '…' : degrees }}</span>
      <span class="c-wstrip-words">
        <template v-if="view === 'looking'">
          <strong>Looking up the weather{{ place?.trim() ? ` at ${place.trim()}` : '' }}</strong>
          <small>From Open-Meteo</small>
        </template>
        <template v-else-if="view === 'filled'">
          <strong>{{ words || weather }}</strong>
          <small>Weather {{ where }}{{ where ? ', ' : '' }}from <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a></small>
        </template>
        <template v-else>
          <strong>{{ degrees ? words : weather }}</strong>
          <small>Your words</small>
        </template>
      </span>
      <button v-if="view === 'filled'" type="button" class="c-wstrip-action" @click="write">Change</button>
      <button v-else-if="view === 'yours' && at" type="button" class="c-wstrip-action" @click="look(true)">Use Open-Meteo’s</button>
      <button v-else-if="view === 'yours'" type="button" class="c-wstrip-action" @click="write">Change</button>
    </div>
    <span v-if="view === 'filled' && stale && lookup === 'failed'" class="c-weather-note" role="status">
      Open-Meteo did not answer, so this is still the weather it gave before.
      <button type="button" class="c-weather-retry" @click="look()">Try again</button>
    </span>
  </div>
</template>

<style scoped>
.c-weather-input { height: 44px; padding: 0 12px; border: 1px solid var(--c-line); border-radius: 10px; background: var(--c-card); color: var(--c-ink); font: inherit; font-size: 15px; font-weight: 400; outline: none; }
.c-weather-input:focus { border-color: #d8cdbf; box-shadow: 0 0 0 3px rgb(226 104 74 / 12%); }
.c-weather-input::placeholder { color: var(--c-faint); }
.c-weather-retry { padding: 0; border: 0; background: none; color: var(--c-accent-ink); font: inherit; font-weight: 600; text-decoration: underline; }
.c-weather-note { color: var(--c-muted); font-size: 13px; font-weight: 400; }
.c-wstrip { display: flex; align-items: center; gap: 14px; min-height: 64px; padding: 10px 16px; border: 0; border-radius: 14px; background: #f3ece2; color: var(--c-ink); font: inherit; text-align: left; }
.c-wstrip.is-waiting { min-height: 48px; border: 1px dashed var(--c-line); background: transparent; cursor: text; }
.c-wstrip-big { flex: none; min-width: 30px; font-size: 34px; line-height: 1; }
.c-wstrip-words { display: grid; flex: 1; gap: 2px; min-width: 0; }
.c-wstrip-words strong { color: var(--c-ink); font-size: 14px; font-weight: 500; }
.c-wstrip.is-waiting strong { color: var(--c-muted); }
.c-wstrip-words small { color: var(--c-muted); font-size: 12px; font-weight: 400; }
.c-wstrip-words a { color: inherit; }
@media (max-width: 760px) {
  /* Safari on iPhone zooms the page into a field whose text is smaller than 16 px, and leaves it zoomed. */
  .c-weather-input { font-size: 16px; }
}
.c-wstrip-action { flex: none; padding: 4px 2px; border: 0; background: none; color: var(--c-accent-ink); font: inherit; font-size: 13px; font-weight: 600; }
</style>

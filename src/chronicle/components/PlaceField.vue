<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, ref, useId } from 'vue'
import type { PlaceSuggestion, SearchState } from '../geocode'
import { GEOCODER, PlaceSearch } from '../geocode'
import CIcon from './CIcon.vue'

// The entry's one Where field (Figma v68). With a geocoder set it suggests places as the person types (v57); a pick
// hands the place to the editor, which keeps its town and position with the entry, and the field then shows the place
// with its town. Words typed without a pick stay the place, as written. A pin dropped without a name shows as "Pinned
// on the map". Without a geocoder, or offline, the field is plain text.
const props = defineProps<{
  /** Where the place is, shown after it: its town, or the line the search gave ("Ghent, East Flanders, Belgium"). */
  detail?: string
  /** The entry's position as "lat, lon", or empty. */
  geo: string
  /** Whether a pin can be dropped on a street map here. */
  canPin: boolean
  /** Where results lean towards: the entry's position, when it has one. */
  near?: { lat: number, lon: number }
  /** For tests: the network and whether the device is online. */
  fetch?: typeof fetch
  online?: () => boolean
}>()
const place = defineModel<string>({ required: true })
const emit = defineEmits<{ pick: [place: PlaceSuggestion], typed: [], clear: [], pin: [] }>()

const geocoder = inject(GEOCODER, undefined)
const id = useId()
const state = ref<SearchState>({ kind: 'idle' })
const open = ref(false)
const active = ref(0)
/** True while the person types in the field; otherwise a known place shows as the place with its town. */
const editing = ref(false)
const input = ref<HTMLInputElement>()
const search = geocoder
  ? new PlaceSearch(geocoder, (next) => {
      state.value = next
      active.value = 0
      open.value = next.kind !== 'idle'
    }, {
      fetch: props.fetch,
      online: props.online,
      language: typeof navigator === 'undefined' ? undefined : navigator.language,
      near: () => props.near,
    })
  : undefined
const places = computed(() => (state.value.kind === 'found' ? state.value.places : []))
const listId = `${id}-places`
const optionId = (i: number) => `${id}-place-${i}`
/** The field shows the place it knows, rather than a text box: a named place with a town or a position, or a bare pin. */
const shown = computed(() => !editing.value && (place.value.trim() !== '' ? (props.detail !== undefined && props.detail !== '') || props.geo.trim() !== '' : props.geo.trim() !== ''))
/** Words without a position: kept as the place, and not on the map. */
const unplaced = computed(() => !editing.value && place.value.trim() !== '' && props.geo.trim() === '' && !open.value)

onBeforeUnmount(() => search?.cancel())

function typed(event: Event) {
  const text = (event.target as HTMLInputElement).value
  place.value = text
  emit('typed')
  search?.input(text)
}

function close() {
  search?.cancel()
  open.value = false
}

function blur() {
  close()
  editing.value = false
}

async function change() {
  editing.value = true
  await nextTick()
  input.value?.focus()
  input.value?.select()
}

function clear() {
  place.value = ''
  close()
  state.value = { kind: 'idle' }
  emit('clear')
  void change()
}

function choose(suggestion: PlaceSuggestion) {
  place.value = suggestion.name
  close()
  state.value = { kind: 'idle' }
  editing.value = false
  emit('pick', suggestion)
}

function key(event: KeyboardEvent) {
  if (!open.value) return
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    close()
  }
  else if (places.value.length === 0) {
    // Nothing to move through or pick.
  }
  else if (event.key === 'ArrowDown') {
    event.preventDefault()
    active.value = (active.value + 1) % places.value.length
  }
  else if (event.key === 'ArrowUp') {
    event.preventDefault()
    active.value = (active.value - 1 + places.value.length) % places.value.length
  }
  else if (event.key === 'Enter') {
    event.preventDefault()
    choose(places.value[active.value]!)
  }
}
</script>

<template>
  <div class="c-field c-place-field">
    <label :id="`${id}-label`" :for="`${id}-input`">Where</label>
    <div v-if="shown" class="c-where c-where-shown">
      <button type="button" class="c-where-show" :aria-label="`Where: ${place.trim() || 'pinned on the map'}. Change the place`" @click="change">
        <CIcon name="places" :size="16" class="c-where-pin" />
        <span class="c-where-name">{{ place.trim() || 'Pinned on the map' }}</span>
        <span class="c-where-town">{{ place.trim() ? detail : geo }}</span>
      </button>
      <button type="button" class="c-where-clear" aria-label="Clear the place" @click="clear"><CIcon name="close" :size="13" /></button>
    </div>
    <div v-else class="c-where">
      <CIcon name="places" :size="16" class="c-where-pin" />
      <input
        :id="`${id}-input`"
        ref="input"
        :value="place"
        class="c-where-input"
        placeholder="Search a place"
        autocomplete="off"
        v-bind="search ? { role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': open, 'aria-controls': listId, 'aria-activedescendant': open && places.length ? optionId(active) : undefined } : {}"
        @input="typed"
        @focus="editing = true"
        @keydown="key"
        @blur="blur"
      >
      <button v-if="canPin && place.trim() === ''" type="button" class="c-where-action" @mousedown.prevent @click="emit('pin')">Drop a pin</button>
      <button v-else-if="place.trim() !== ''" type="button" class="c-where-clear" aria-label="Clear the place" @mousedown.prevent @click="clear"><CIcon name="close" :size="13" /></button>
    </div>
    <p v-if="unplaced" class="c-where-note">
      Not on the map.
      <button v-if="canPin" type="button" class="c-link" @click="emit('pin')">Drop a pin to put it there.</button>
    </p>
    <div v-if="search && open" class="c-places-pop" @mousedown.prevent>
      <ul v-if="places.length" :id="listId" role="listbox" aria-label="Places" class="c-places-list">
        <li
          v-for="(suggestion, i) in places"
          :id="optionId(i)"
          :key="`${suggestion.name}|${suggestion.where}`"
          role="option"
          :aria-selected="i === active"
          class="c-places-option"
          :class="{ 'is-active': i === active }"
          @mouseenter="active = i"
          @click="choose(suggestion)"
        >
          <CIcon name="places" :size="16" class="c-places-icon" />
          <span class="c-places-text">
            <span class="c-places-name">{{ suggestion.name }}</span>
            <span v-if="suggestion.where" class="c-places-where">{{ suggestion.where }}</span>
          </span>
        </li>
      </ul>
      <p v-else :id="listId" class="c-places-message" role="status">
        <template v-if="state.kind === 'looking'">Looking for places…</template>
        <template v-else-if="state.kind === 'none'">No places match "{{ state.query }}". Your words are kept as the place.</template>
        <template v-else>Place search is not available right now. Type the place yourself, or drop a pin.</template>
      </p>
      <p v-if="state.kind === 'found' || state.kind === 'none'" class="c-places-credit">Places from Photon · © OpenStreetMap contributors</p>
    </div>
  </div>
</template>

<style scoped>
.c-place-field { position: relative; }
.c-where { display: flex; align-items: center; gap: 8px; height: 44px; padding: 0 12px; border: 1px solid var(--c-line); border-radius: 10px; background: var(--c-card); }
.c-where:focus-within { border-color: #d8cdbf; box-shadow: 0 0 0 3px rgb(226 104 74 / 12%); }
.c-where-shown { padding-right: 8px; }
.c-where-pin { flex: none; color: var(--c-accent); }
.c-where-input { flex: 1; min-width: 0; height: 100%; padding: 0; border: 0; background: transparent; color: var(--c-ink); font: inherit; font-size: 15px; font-weight: 400; outline: none; }
.c-where-input::placeholder { color: var(--c-faint); }
.c-where-show { display: flex; flex: 1; align-items: center; gap: 8px; min-width: 0; height: 100%; padding: 0; border: 0; background: none; color: var(--c-ink); font: inherit; text-align: left; cursor: text; }
.c-where-name { flex: none; max-width: 60%; overflow: hidden; font-size: 15px; font-weight: 500; text-overflow: ellipsis; white-space: nowrap; }
.c-where-town { min-width: 0; overflow: hidden; color: var(--c-muted); font-size: 14px; font-weight: 400; text-overflow: ellipsis; white-space: nowrap; }
.c-where-clear { display: grid; flex: none; width: 28px; height: 28px; place-items: center; padding: 0; border: 0; border-radius: 50%; background: none; color: var(--c-faint); }
.c-where-clear:hover { background: #f3ece3; color: var(--c-muted); }
.c-where-action { flex: none; padding: 4px 6px; border: 0; background: none; color: var(--c-accent-ink); font: inherit; font-size: 13px; font-weight: 600; }
.c-where-note { margin: 0; color: var(--c-muted); font-size: 13px; font-weight: 400; }
.c-link { padding: 0; border: 0; background: none; color: var(--c-accent-ink); font: inherit; font-weight: 500; text-decoration: underline; text-underline-offset: 2px; }
.c-places-pop { position: absolute; top: calc(100% + 6px); left: 0; z-index: 20; width: max(100%, 340px); max-width: calc(100vw - 40px); padding: 6px; border: 1px solid var(--c-line); border-radius: 14px; background: var(--c-card); box-shadow: 0 12px 32px rgb(30 26 20 / 14%); font-weight: 400; }
.c-places-list { margin: 0; padding: 0; list-style: none; }
.c-places-option { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: 8px; cursor: pointer; }
.c-places-option.is-active { background: var(--c-accent-soft); }
.c-places-icon { flex: none; color: var(--c-muted); }
.c-places-text { display: grid; gap: 2px; min-width: 0; }
.c-places-name { color: var(--c-ink); font-size: 15px; font-weight: 500; }
.c-places-where { overflow: hidden; color: var(--c-muted); font-size: 13px; text-overflow: ellipsis; white-space: nowrap; }
.c-places-message { margin: 0; padding: 12px; color: var(--c-muted); font-size: 14px; }
.c-places-credit { margin: 0; padding: 8px 12px 6px; border-top: 1px solid var(--c-line); color: var(--c-faint); font-size: 11.5px; }
@media (max-width: 760px) {
  .c-places-pop { width: 100%; max-width: none; }
  /* Safari on iPhone zooms the page into a field whose text is smaller than 16 px, and leaves it zoomed. */
  .c-where-input { font-size: 16px; }
}
</style>

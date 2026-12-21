<script setup lang="ts">
import { Button } from '@/components/ui/button'
import { backdrop } from '@/suite/scrim'
import { Input } from '@/components/ui/input'
import { computed, inject, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import type { EntryText } from '../entry-text'
import { parseGeo } from '../entry-text'
import type { Entry, Journal } from '../journal'
import { DAILY } from '../journal'
import type { PhotoTools, Prepared } from '../photo'
import { PhotoError, browserTools, preparePhoto } from '../photo'
import type { PlaceSuggestion } from '../geocode'
import { MAP_STYLE, formatGeo, streetMapPossible } from '../map'
import CIcon from './CIcon.vue'
import JournalPicker from './JournalPicker.vue'
import PersonChip from './PersonChip.vue'
import PhotoImg from './PhotoImg.vue'
import PinDrop from './PinDrop.vue'
import PlaceField from './PlaceField.vue'
import WeatherStrip from './WeatherStrip.vue'

/** `shelf`: the journal the person is looking at, where a new entry goes unless they pick another. */
const props = defineProps<{ journal: Journal, entry?: Entry, shelf?: string, today: string, /** The day a new entry starts on, else today. */ day?: string, tools?: PhotoTools, fetch?: typeof fetch, weatherFetch?: typeof fetch }>()
/** The journal picker's value for "a new journal". */
const NEW = 'new'
const emit = defineEmits<{ saved: [entry: Entry], removed: [], close: [] }>()
const scrim = backdrop(() => leave())

const now = new Date()
const form = reactive({
  title: props.entry?.title ?? '',
  day: props.entry?.day ?? props.day ?? props.today,
  time: props.entry?.body.time ?? `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
  place: props.entry?.body.place ?? '',
  town: props.entry?.body.town ?? '',
  geo: props.entry?.body.geo ? `${props.entry.body.geo.lat}, ${props.entry.body.geo.lon}` : '',
  weather: props.entry?.body.weather ?? '',
  weatherFrom: props.entry?.body.weatherFrom,
  text: props.entry?.body.text ?? '',
  about: [...(props.entry?.about ?? [])],
  photos: [...(props.entry?.body.photos ?? [])],
  book: props.journal.journal(props.entry?.journal ?? props.shelf ?? DAILY).key,
  newBook: '',
})
// A person or journal added while writing is named by its address once stored: the form follows.
watch(() => [props.journal.state.people, props.journal.state.journals], () => {
  form.about = form.about.map(link => props.journal.personKey(link))
  if (form.book !== NEW) form.book = props.journal.journalKey(form.book)
})
/**
 * Close, Esc and a press beside the editor ask first when something was written; Cancel throws it away at once.
 * What the editor fills in by itself, such as the weather, is no change of the person's.
 */
const firstBook = form.book
const written = () => JSON.stringify([
  form.title, form.text, form.day, form.time, form.place, form.geo, form.about, form.photos.map(photo => photo.iri), added.value.length,
  form.weatherFrom ? '' : form.weather,
  // A journal's key changes once it is stored, so compare the keys as they are now.
  props.journal.journalKey(form.book) === props.journal.journalKey(firstBook), form.newBook,
])
const asking = ref(false)
const titleField = ref<HTMLInputElement>()
const keepButton = ref<{ $el: HTMLElement }>()
let before = ''
function leave() {
  if (busy.value) return
  if (written() === before) {
    emit('close')
    return
  }
  asking.value = true
  void nextTick(() => keepButton.value?.$el.focus())
}
/** Esc with the journal menu or the place list open closes that first; it may be gone by the time the key gets here. */
let menuUp = false
const look = () => { menuUp = document.querySelector('.c-jmenu, .c-places-pop') !== null }
function escape(event: KeyboardEvent) {
  if (event.key !== 'Escape' || event.defaultPrevented || menuUp) return
  if (asking.value) asking.value = false
  else leave()
}
onMounted(() => {
  before = written()
  window.addEventListener('keydown', look, { capture: true })
  window.addEventListener('keydown', escape)
  // A phone would open its keyboard over the form before the person has seen it.
  if (!props.entry && globalThis.matchMedia?.('(max-width: 760px)').matches !== true) titleField.value?.focus()
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', look, { capture: true })
  window.removeEventListener('keydown', escape)
})
const bookProblem = computed(() => form.book === NEW && form.newBook.trim() === '')
const added = ref<(Prepared & { url: string, caption: string })[]>([])
const busy = ref(false)
const failure = ref<string>()
const near = computed(() => parseGeo(form.geo))
/** The line after the place in the Where field: what the search said for a place just picked, else the town. */
const detail = ref<string | undefined>(form.town || undefined)
/** True once the person asked to drop a pin, so the map shows before there is a position. */
const pinning = ref(false)
const canPin = streetMapPossible(inject(MAP_STYLE, undefined))
const chosen = computed(() => (form.book === NEW ? undefined : props.journal.journal(form.book)))

/** A suggested place fills the place, its town and the position, which moves the pin. */
function pick(place: PlaceSuggestion) {
  form.town = place.town ?? ''
  form.geo = formatGeo(place.lat, place.lon)
  // The field shows the town and country (Figma v68: "Patershol  Ghent, Belgium"); the list showed the whole line.
  const short = [place.town, place.country].filter(part => part && part !== place.name).join(', ')
  detail.value = short || place.where || place.town
}

/** Typed words are a place of their own: the town of an earlier pick no longer belongs to it. The pin stays where it
    is, on the map below, to drag or clear. */
function typedPlace() {
  form.town = ''
  detail.value = undefined
}

function clearPlace() {
  form.town = ''
  form.geo = ''
  detail.value = undefined
  pinning.value = false
}

/** Someone not yet among the people: their name, added to the people of the persona and to this entry. */
const adding = ref(false)
const newPerson = ref('')
const personInput = ref<HTMLInputElement>()
async function addSomeone() {
  adding.value = true
  await nextTick()
  personInput.value?.focus()
}
function keepSomeone() {
  const name = newPerson.value.trim()
  if (name) {
    const person = props.journal.addPerson({ name })
    form.about = [...form.about, person.iri]
  }
  newPerson.value = ''
  adding.value = false
}

/** Safari on iPhone can end a date or time wheel with only a change event, so the field reads it from both. */
function valueOf(event: Event) {
  return (event.target as HTMLInputElement).value
}

function toggle(link: string) {
  form.about = form.about.includes(link) ? form.about.filter(l => l !== link) : [...form.about, link]
}

async function choose(event: Event) {
  const input = event.target as HTMLInputElement
  const files = [...(input.files ?? [])]
  input.value = ''
  failure.value = undefined
  for (const file of files) {
    try {
      const prepared = await preparePhoto(file, props.tools ?? browserTools)
      added.value.push({ ...prepared, url: URL.createObjectURL(prepared.image), caption: '' })
    }
    catch (error) {
      failure.value = error instanceof PhotoError ? error.message : 'Chronicle could not open that photo.'
    }
  }
}

onBeforeUnmount(() => added.value.forEach(photo => URL.revokeObjectURL(photo.url)))

async function save() {
  if (bookProblem.value) return
  busy.value = true
  failure.value = undefined
  try {
    const photos = [...form.photos]
    for (const photo of added.value) {
      const stored = await props.journal.addPhoto(photo.image, { caption: photo.caption, about: form.about, ...(photo.taken ? { taken: photo.taken } : {}) })
      photos.push({ iri: stored.iri, caption: photo.caption })
    }
    added.value = []
    const geo = parseGeo(form.geo)
    const body: EntryText = {
      text: form.text,
      photos,
      ...(form.place.trim() ? { place: form.place.trim() } : {}),
      ...(form.town.trim() ? { town: form.town.trim() } : {}),
      ...(geo ? { geo } : {}),
      ...(form.weather.trim() ? { weather: form.weather.trim() } : {}),
      ...(form.weather.trim() && form.weatherFrom ? { weatherFrom: form.weatherFrom } : {}),
      ...(form.time ? { time: form.time } : {}),
      ...(props.entry?.body.sample ? { sample: true } : {}),
    }
    const book = form.book === NEW ? props.journal.addJournal(form.newBook).key : form.book
    const draft = { title: form.title, day: form.day, about: form.about, body, journal: book }
    emit('saved', props.entry ? await props.journal.updateEntry(props.entry, draft) : await props.journal.createEntry(draft))
  }
  catch (error) {
    failure.value = error instanceof Error && error.message ? error.message : 'Chronicle could not save the entry.'
  }
  finally {
    busy.value = false
  }
}

async function remove() {
  if (!props.entry) return
  busy.value = true
  try {
    await props.journal.removeEntry(props.entry)
    emit('removed')
  }
  catch (error) {
    failure.value = error instanceof Error ? error.message : 'Chronicle could not delete the entry.'
  }
  finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="c-dialog-backdrop" @pointerdown="scrim.onPointerdown" @click="scrim.onClick">
    <form class="c-dialog c-editor" :aria-label="entry ? 'Edit entry' : 'Write an entry'" @submit.prevent="save">
      <header class="c-editor-head">
        <span class="c-editor-in">
          <span class="c-eyebrow">{{ entry ? 'Entry in' : 'New entry in' }}</span>
          <JournalPicker v-model="form.book" :journals="journal.state.journals" :new-key="NEW" />
        </span>
        <Button type="button" variant="ghost" size="lg" class="c-btn rounded-full" aria-label="Close" @click="leave"><CIcon name="close" :size="16" /></Button>
      </header>
      <label v-if="form.book === NEW" class="c-field c-editor-newbook">Name of the new journal<Input v-model="form.newBook" class="c-field-input" placeholder="Lisbon in May" :aria-invalid="bookProblem"/></label>
      <input ref="titleField" v-model="form.title" class="c-editor-title c-title" aria-label="Title" placeholder="Title" autocomplete="off">
      <div class="c-editor-row">
        <label class="c-field">Day<Input v-model="form.day" class="c-field-input c-editor-when" type="date" required @change="form.day = valueOf($event)"/></label>
        <label class="c-field">Time<Input v-model="form.time" class="c-field-input c-editor-when" type="time" @change="form.time = valueOf($event)"/></label>
      </div>
      <PlaceField v-model="form.place" :detail="detail" :geo="form.geo" :can-pin="canPin" :near="near" :fetch="fetch" @pick="pick" @typed="typedPlace" @clear="clearPlace" @pin="pinning = true" />
      <PinDrop v-model="form.geo" :journal="journal" :open="pinning || form.geo.trim() !== ''" />
      <WeatherStrip v-model="form.weather" v-model:from="form.weatherFrom" :at="near" :day="form.day" :time="form.time || undefined" :today="today" :place="form.place" :fetch="weatherFetch" />
      <textarea v-model="form.text" class="c-input" aria-label="Your entry" placeholder="What happened?" />

      <div class="c-field" role="group" aria-labelledby="c-with-label">
        <span id="c-with-label">With</span>
        <div class="c-editor-people">
          <button v-for="person in journal.state.people" :key="person.iri" type="button" class="c-chip-toggle" :aria-pressed="form.about.includes(person.iri)" @click="toggle(person.iri)">
            <PersonChip :name="person.name" :off="!form.about.includes(person.iri)" />
          </button>
          <input v-if="adding" ref="personInput" v-model="newPerson" class="c-someone-input" aria-label="Name of someone else" placeholder="Their name" @keydown.enter.prevent="keepSomeone" @keydown.esc.stop.prevent="adding = false; newPerson = ''" @blur="keepSomeone">
          <button v-else type="button" class="c-someone" @click="addSomeone">+ Someone else</button>
        </div>
      </div>

      <div class="c-field">
        Photos
        <div class="c-editor-photos">
          <div v-for="photo in form.photos" :key="photo.iri" class="c-editor-photo c-photo-frame">
            <PhotoImg :journal="journal" :iri="photo.iri" :alt="photo.caption" />
            <button type="button" class="c-editor-drop" :aria-label="`Take ${photo.caption || 'this photo'} out of the entry`" @click="form.photos = form.photos.filter(p => p.iri !== photo.iri)"><CIcon name="close" :size="12" /></button>
          </div>
          <div v-for="(photo, i) in added" :key="photo.url" class="c-editor-photo c-photo-frame">
            <img class="c-photo" :src="photo.url" alt="">
            <button type="button" class="c-editor-drop" aria-label="Take this photo out" @click="added.splice(i, 1)"><CIcon name="close" :size="12" /></button>
          </div>
          <label class="c-editor-photo c-editor-pick"><CIcon name="photo" :size="18" /><span>Add</span><input type="file" accept="image/*,.heic,.heif" multiple hidden aria-label="Add photos" @change="choose"></label>
        </div>
        <span class="c-faint c-small">Photos are made smaller, and camera details such as where they were taken are removed.</span>
      </div>

      <p v-if="failure" class="c-error" role="alert">{{ failure }}</p>
      <footer v-if="asking" class="c-editor-foot" role="group" aria-label="Unsaved changes">
        <span class="c-editor-ask">{{ entry ? 'Discard your changes?' : 'Discard this entry?' }}</span>
        <span class="c-editor-gap" />
        <Button ref="keepButton" type="button" variant="outline" size="lg" class="c-btn rounded-full" @click="asking = false">Keep writing</Button>
        <Button type="button" variant="default" size="lg" class="c-btn rounded-full" @click="emit('close')">Discard</Button>
      </footer>
      <footer v-else class="c-editor-foot">
        <Button v-if="entry" type="button" variant="ghost" size="lg" class="c-btn rounded-full c-editor-delete" :disabled="busy" @click="remove"><CIcon name="trash" :size="15" /> Delete</Button>
        <span v-else class="c-editor-where">{{ chosen ? `Saved in ${chosen.title}` : form.newBook.trim() ? `Saved in ${form.newBook.trim()}` : 'Saved in a new journal' }}</span>
        <span class="c-editor-gap" />
        <Button type="button" variant="outline" size="lg" class="c-btn rounded-full" :disabled="busy" @click="emit('close')">Cancel</Button>
        <Button type="submit" variant="default" size="lg" class="c-btn rounded-full c-editor-save" :disabled="busy || bookProblem">{{ busy ? 'Saving…' : entry ? 'Save' : 'Create entry' }}</Button>
      </footer>
    </form>
  </div>
</template>

<style scoped>
.c-editor { display: grid; gap: 16px; }
.c-editor-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: -4px; }
.c-editor-in { display: flex; align-items: center; gap: 10px; min-width: 0; }
.c-editor-title { width: 100%; padding: 0; border: 0; background: transparent; font-size: 34px; outline: none; }
.c-editor-row { display: grid; grid-template-columns: repeat(2, minmax(0, 176px)); gap: 12px; }
.c-editor-row > .c-field { min-width: 0; }
/* Safari draws date and time fields its own way: centred, at a width of their own that can push past the sheet.
   Plain fields fill their column and read from the left, like the other fields. */
.c-editor-when { display: block; min-width: 0; -webkit-appearance: none; appearance: none; text-align: left; }
.c-editor-when::-webkit-date-and-time-value { min-height: 1.4em; margin: 0; text-align: left; }
.c-editor > textarea { min-height: 100px; }
.c-editor-people { display: flex; flex-wrap: wrap; gap: 8px; }
.c-chip-toggle { padding: 0; border: 0; background: none; }
.c-chip-toggle :deep(.c-chip) { height: 30px; padding-right: 12px; font-size: 13px; }
.c-chip-toggle :deep(.c-chip.is-off) { border: 1px solid var(--c-line); background: var(--c-card); color: var(--c-muted); font-weight: 500; }
.c-chip-toggle :deep(.c-chip.is-off .c-avatar) { background: var(--c-line); color: var(--c-muted); }
.c-someone { height: 30px; padding: 0 12px; border: 1px dashed var(--c-line); border-radius: 999px; background: none; color: var(--c-muted); font: inherit; font-size: 13px; font-weight: 500; }
.c-someone:hover { border-color: #d9cfc2; color: var(--c-ink); }
.c-someone-input { width: 160px; height: 30px; padding: 0 12px; border: 1px solid #d9cfc2; border-radius: 999px; background: var(--c-card); color: var(--c-ink); font: inherit; font-size: 13px; font-weight: 400; outline: none; }
.c-editor-photos { display: grid; grid-template-columns: repeat(auto-fill, 64px); gap: 8px; }
.c-editor-photo { position: relative; width: 64px; height: 64px; }
.c-editor-drop { position: absolute; top: 4px; right: 4px; display: grid; width: 20px; height: 20px; place-items: center; padding: 0; border: 0; border-radius: 50%; background: rgb(30 27 24 / 60%); color: #fff; }
.c-editor-pick { display: grid; place-content: center; justify-items: center; gap: 2px; border: 1.5px dashed var(--c-line); border-radius: 10px; color: var(--c-muted); font-size: 11px; font-weight: 500; cursor: pointer; }
.c-small { font-weight: 400; }
.c-editor-foot { display: flex; align-items: center; gap: 8px; padding-top: 14px; border-top: 1px solid var(--c-line); }

.c-editor-ask { font-size: 14px; font-weight: 500; }
.c-editor-where { color: var(--c-faint); font-size: 13px; }
.c-editor-delete { margin-left: -12px; }
.c-editor-gap { flex: 1; }

/* Phone (Figma v68 520:9816): the sheet fills the screen, the writing comes right under the title as on the reading
   page, and Cancel and Create entry stay in reach at the bottom, Create entry across the rest of the row. */
@media (max-width: 760px) {
  .c-editor { display: flex; flex-direction: column; max-height: 100dvh; height: 100dvh; padding: 18px 20px 0; overflow-x: hidden; border-radius: 0; gap: 14px; }
  .c-editor > * { min-width: 0; }
  .c-editor > * { flex: none; }
  .c-editor-head { order: 0; margin-right: -8px; }
  .c-editor-newbook { order: 1; }
  .c-editor-title { order: 2; font-size: 30px; line-height: 1.1; }
  .c-editor > textarea { order: 3; min-height: 120px; padding: 0 0 12px; border: 0; border-bottom: 1px solid var(--c-line); border-radius: 0; background: transparent; resize: none; }
  .c-editor > :not(.c-editor-head, .c-editor-newbook, .c-editor-title, textarea) { order: 4; }
  .c-editor-row { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  /* Safari on iPhone zooms the page into a field whose text is smaller than 16 px, and leaves it zoomed. */
  .c-editor :deep(.c-field-input), .c-someone-input { font-size: 16px; }
  .c-editor-photos { grid-template-columns: repeat(auto-fill, 64px); }
  .c-editor-where { display: none; }
  .c-editor-gap { display: none; }
  .c-editor-foot { position: sticky; bottom: 0; margin: auto -20px 0; padding: 12px 20px calc(12px + env(safe-area-inset-bottom)); background: var(--c-paper); }
  .c-editor-save { flex: 1; }
}
</style>

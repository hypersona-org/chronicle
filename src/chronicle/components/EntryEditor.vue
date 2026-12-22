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
const wordsField = ref<HTMLTextAreaElement>()
/** Enter in the title goes on to the words: it does not store an entry that has only a title. */
function toWords(event: KeyboardEvent) {
  if (event.isComposing) return
  event.preventDefault()
  wordsField.value?.focus()
}
/** The person can write at once. An entry that is there already keeps its place on the page, with the cursor after its words. */
function startWriting() {
  if (!props.entry) {
    titleField.value?.focus()
    return
  }
  // A phone would open its keyboard over the entry before the person has seen it.
  if (globalThis.matchMedia?.('(max-width: 760px)').matches === true) return
  wordsField.value?.focus({ preventScroll: true })
  wordsField.value?.setSelectionRange(form.text.length, form.text.length)
}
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
  startWriting()
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', look, { capture: true })
  window.removeEventListener('keydown', escape)
})
const bookProblem = computed(() => form.book === NEW && form.newBook.trim() === '')
const added = ref<(Prepared & { url: string, caption: string })[]>([])
const busy = ref(false)
/** A new entry with nothing in it is not stored. The day, the time and weather that filled itself in are not writing. */
const blank = computed(() => !props.entry && !form.title.trim() && !form.text.trim() && !form.place.trim() && !form.geo.trim()
  && form.about.length === 0 && form.photos.length === 0 && added.value.length === 0 && (form.weatherFrom !== undefined || !form.weather.trim()))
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
  if (bookProblem.value || blank.value) return
  // Saving an entry the person only looked at leaves it as it is.
  if (props.entry && written() === before && form.weather === (props.entry.body.weather ?? '')) {
    emit('close')
    return
  }
  busy.value = true
  failure.value = undefined
  try {
    // A stored photo joins the entry's photos at once, so a second try after a failure still has it and stores it only once.
    for (const photo of [...added.value]) {
      // One can be taken out while another is being stored.
      if (!added.value.includes(photo)) continue
      const stored = await props.journal.addPhoto(photo.image, { caption: photo.caption, about: form.about, ...(photo.taken ? { taken: photo.taken } : {}) })
      form.photos = [...form.photos, { iri: stored.iri, caption: photo.caption }]
      added.value = added.value.filter(other => other.url !== photo.url)
      URL.revokeObjectURL(photo.url)
    }
    const geo = parseGeo(form.geo)
    const body: EntryText = {
      text: form.text,
      photos: form.photos,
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
      <div class="c-editor-panes">
        <div class="c-write">
          <input ref="titleField" v-model="form.title" class="c-editor-title c-title" aria-label="Title" placeholder="Title" autocomplete="off" @keydown.enter="toWords">
          <!-- The words a second time, unseen, hold the page as tall as they are, so it grows while the person writes. -->
          <div class="c-words" :data-words="form.text">
            <textarea ref="wordsField" v-model="form.text" aria-label="Your entry" placeholder="What happened?" />
          </div>
          <fieldset class="c-editor-pictures" aria-label="Photos">
            <div class="c-editor-photos">
              <div v-for="photo in form.photos" :key="photo.iri" class="c-editor-photo c-photo-frame">
                <PhotoImg :journal="journal" :iri="photo.iri" :alt="photo.caption" />
                <button type="button" class="c-editor-drop" :aria-label="`Take ${photo.caption || 'this photo'} out of the entry`" @click="form.photos = form.photos.filter(p => p.iri !== photo.iri)"><CIcon name="close" :size="12" /></button>
              </div>
              <div v-for="(photo, i) in added" :key="photo.url" class="c-editor-photo c-photo-frame">
                <img class="c-photo" :src="photo.url" alt="">
                <button type="button" class="c-editor-drop" aria-label="Take this photo out" @click="added.splice(i, 1)"><CIcon name="close" :size="12" /></button>
              </div>
              <label class="c-editor-photo c-editor-pick"><CIcon name="photo" :size="18" /><span>{{ form.photos.length + added.length ? 'Add' : 'Add photos' }}</span><input type="file" accept="image/*,.heic,.heif" multiple class="c-editor-file" aria-label="Add photos" @change="choose"></label>
            </div>
            <span v-if="added.length" class="c-faint c-small">Photos are made smaller, and camera details such as where they were taken are removed.</span>
          </fieldset>
        </div>
        <aside class="c-facts" aria-label="About this entry">
          <div class="c-editor-row">
            <label class="c-field">Day<Input v-model="form.day" class="c-field-input c-editor-when" type="date" required @change="form.day = valueOf($event)"/></label>
            <label class="c-field">Time<Input v-model="form.time" class="c-field-input c-editor-when" type="time" @change="form.time = valueOf($event)"/></label>
          </div>
          <PlaceField v-model="form.place" :detail="detail" :geo="form.geo" :can-pin="canPin" :near="near" :fetch="fetch" @pick="pick" @typed="typedPlace" @clear="clearPlace" @pin="pinning = true" />
          <PinDrop v-model="form.geo" :journal="journal" :open="pinning || form.geo.trim() !== ''" />
          <WeatherStrip v-model="form.weather" v-model:from="form.weatherFrom" :at="near" :day="form.day" :time="form.time || undefined" :today="today" :place="form.place" :fetch="weatherFetch" />
          <fieldset class="c-field c-editor-with" aria-labelledby="c-with-label">
            <span id="c-with-label">With</span>
            <div class="c-editor-people">
              <button v-for="person in journal.state.people" :key="person.iri" type="button" class="c-chip-toggle" :aria-pressed="form.about.includes(person.iri)" @click="toggle(person.iri)">
                <PersonChip :name="person.name" :off="!form.about.includes(person.iri)" />
              </button>
              <input v-if="adding" ref="personInput" v-model="newPerson" class="c-someone-input" aria-label="Name of someone else" placeholder="Their name" @keydown.enter.prevent="keepSomeone" @keydown.esc.stop.prevent="adding = false; newPerson = ''" @blur="keepSomeone">
              <button v-else type="button" class="c-someone" @click="addSomeone">+ Someone else</button>
            </div>
          </fieldset>
        </aside>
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
        <Button type="submit" variant="default" size="lg" class="c-btn rounded-full c-editor-save" :disabled="busy || bookProblem || blank">{{ busy ? 'Saving…' : entry ? 'Save' : 'Create entry' }}</Button>
      </footer>
    </form>
  </div>
</template>

<style scoped>
/* The page to write on, with the facts of the day beside it. Each side scrolls by itself. */
.c-editor { display: flex; flex-direction: column; width: min(1040px, 100%); min-height: min(660px, calc(100dvh - 40px)); padding: 0; overflow: hidden; }
.c-editor-panes { display: grid; flex: 1 1 auto; grid-template-columns: minmax(0, 1fr) 344px; grid-template-rows: minmax(0, 1fr); min-height: 0; }
.c-write { display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; gap: 14px; min-width: 0; padding: 14px 48px 32px; overflow-y: auto; }
.c-words { display: grid; font: 19px/1.6 var(--f-text); }
.c-words::after, .c-words > textarea { grid-area: 1 / 1; min-width: 0; min-height: 130px; padding: 0; white-space: pre-wrap; overflow-wrap: break-word; }
.c-words::after { content: attr(data-words) ' '; visibility: hidden; }
.c-words > textarea { width: 100%; border: 0; background: transparent; color: var(--c-ink); font: inherit; outline: none; resize: none; overflow: hidden; }
.c-facts { display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; gap: 18px; min-width: 0; margin: 0 20px 20px 0; padding: 20px; border-radius: 18px; background: var(--c-sidebar); overflow-y: auto; }
.c-facts :deep(.c-field) { grid-template-columns: minmax(0, 1fr); }
.c-facts :deep(.c-places-pop) { width: 100%; }
.c-editor-with, .c-editor-pictures { min-width: 0; margin: 0; padding: 0; border: 0; }
.c-editor-pictures { display: grid; gap: 8px; }
.c-editor > .c-error { margin: 0 48px 12px; }
.c-editor-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 18px 20px 12px 48px; }
.c-editor-newbook { padding: 0 48px 12px; }
.c-editor-in { display: flex; align-items: center; gap: 10px; min-width: 0; }
.c-editor-title { width: 100%; padding: 0; border: 0; background: transparent; font-size: 48px; line-height: 1.1; outline: none; }
.c-editor-row { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); gap: 8px; }
.c-editor-row > .c-field { min-width: 0; }
/* Safari draws date and time fields its own way: centred, at a width of their own that can push past the sheet.
   Plain fields fill their column and read from the left, like the other fields. */
.c-editor-when { display: block; min-width: 0; -webkit-appearance: none; appearance: none; text-align: left; }
.c-editor-when::-webkit-date-and-time-value { min-height: 1.4em; margin: 0; text-align: left; }
.c-editor-people { display: flex; flex-wrap: wrap; gap: 8px; }
.c-chip-toggle { padding: 0; border: 0; background: none; }
.c-chip-toggle :deep(.c-chip) { height: 30px; padding-right: 12px; font-size: 13px; }
.c-chip-toggle :deep(.c-chip.is-off) { border: 1px solid var(--c-line); background: var(--c-card); color: var(--c-muted); font-weight: 500; }
.c-chip-toggle :deep(.c-chip.is-off .c-avatar) { background: var(--c-line); color: var(--c-muted); }
.c-someone { height: 30px; padding: 0 12px; border: 1px dashed var(--c-line); border-radius: 999px; background: none; color: var(--c-muted); font: inherit; font-size: 13px; font-weight: 500; }
.c-someone:hover { border-color: #d9cfc2; color: var(--c-ink); }
.c-someone-input { width: 160px; height: 30px; padding: 0 12px; border: 1px solid #d9cfc2; border-radius: 999px; background: var(--c-card); color: var(--c-ink); font: inherit; font-size: 13px; font-weight: 400; outline: none; }
.c-editor-photos { display: flex; flex-wrap: wrap; gap: 10px; }
.c-editor-photo { position: relative; width: 112px; height: 84px; }
.c-editor-drop { position: absolute; top: 4px; right: 4px; display: grid; width: 20px; height: 20px; place-items: center; padding: 0; border: 0; border-radius: 50%; background: rgb(30 27 24 / 60%); color: #fff; }
.c-editor-pick { display: grid; place-content: center; justify-items: center; gap: 2px; width: auto; min-width: 84px; padding: 0 16px; border-radius: 10px; background: rgb(30 27 24 / 4%); color: var(--c-muted); font-size: 13px; font-weight: 500; cursor: pointer; }
.c-editor-pick:hover { background: rgb(30 27 24 / 7%); }
.c-editor-file { position: absolute; width: 1px; height: 1px; opacity: 0; }
.c-editor-pick:focus-within { outline: 2px solid var(--c-accent); outline-offset: 2px; }
.c-small { font-size: 12px; }
.c-editor-foot { display: flex; align-items: center; gap: 8px; padding: 14px 20px 18px 48px; border-top: 1px solid var(--c-line); }

.c-editor-ask { font-size: 14px; font-weight: 500; }
.c-editor-where { color: var(--c-faint); font-size: 13px; }
.c-editor-delete { margin-left: -12px; }
.c-editor-gap { flex: 1; }

/* Phone: the sheet fills the screen and scrolls as one page. The facts are rows under the words, what it is at the left
   and the answer beside it, and Cancel and Create entry stay in reach at the bottom. */
@media (max-width: 760px) {
  .c-editor { height: 100dvh; max-height: 100dvh; padding: 18px 20px 0; border-radius: 0; overflow: hidden auto; /* Writing stays above the buttons. */ scroll-padding-bottom: 96px; }
  .c-editor > * { flex: none; }
  .c-editor-head { margin-right: -8px; padding: 0 0 14px; }
  .c-editor-newbook { padding: 0 0 14px; }
  .c-editor-panes { display: block; }
  .c-write { padding: 0 0 14px; overflow: visible; }
  .c-editor-title { font-size: 36px; }
  .c-words { font-size: 18px; }
  .c-words::after, .c-words > textarea { min-height: 180px; }
  .c-editor-pick { grid-auto-flow: column; align-items: center; gap: 8px; height: 44px; font-size: 14px; }
  .c-facts { gap: 0; margin: 0; padding: 0 0 20px; border-top: 1px solid var(--c-line); border-radius: 0; background: transparent; overflow: visible; }
  .c-editor-row { grid-template-columns: minmax(0, 1fr); gap: 0; }
  .c-facts :deep(.c-field) { grid-template-columns: 76px minmax(0, 1fr); align-items: center; gap: 0 8px; min-height: 54px; border-bottom: 1px solid var(--c-line); }
  .c-facts :deep(.c-field:has(input:focus)) { border-bottom-color: var(--c-accent); }
  .c-facts :deep(.c-field > :nth-child(n + 3)) { grid-column: 2; margin-bottom: 10px; }
  .c-facts :deep(.c-field > .c-wstrip) { grid-column: 1 / -1; margin: 8px 0; }
  .c-facts :deep(.c-field > .c-places-pop) { margin: 0; }
  .c-facts :deep(.c-pin-drop) { padding: 10px 0; border-bottom: 1px solid var(--c-line); }
  .c-facts :deep(:is(.c-field-input, .c-where, .c-weather-input)) { padding-right: 0; padding-left: 0; border: 0; background: transparent; box-shadow: none; }
  /* Safari on iPhone zooms the page into a field whose text is smaller than 16 px, and leaves it zoomed. */
  .c-editor :deep(.c-field-input), .c-someone-input { font-size: 16px; }
  .c-editor-people { gap: 14px 8px; padding: 12px 0; }
  /* A thumb needs more than the drawn size. */
  .c-chip-toggle, .c-someone { position: relative; }
  .c-chip-toggle::after, .c-someone::after { content: ''; position: absolute; inset: -7px 0; }
  .c-editor-drop::after { content: ''; position: absolute; inset: -12px; }
  .c-editor > .c-error { margin: 0 0 12px; }
  .c-editor-where { display: none; }
  .c-editor-gap { display: none; }
  .c-editor-foot { position: sticky; bottom: 0; margin: auto -20px 0; padding: 12px 20px calc(12px + env(safe-area-inset-bottom)); background: var(--c-paper); }
  .c-editor-save { flex: 1; }
}
</style>

<script setup lang="ts">
import { Button } from '@/components/ui/button'
import '@fontsource/instrument-serif/400.css'
import '@fontsource/instrument-serif/400-italic.css'
import '@fontsource-variable/instrument-sans'
import '@fontsource-variable/literata'
import './chronicle.css'
import type { Client, OAuthSession } from '@hypersona-org/sdk'
import { LwsError, bearerFetch } from '@hypersona-org/sdk'
import { useOnline } from '@vueuse/core'
import { computed, inject, nextTick, onBeforeUnmount, onMounted, provide, ref, shallowRef, watch } from 'vue'
import { SUITE, partHref } from '@/suite/suite'
import CIcon from './components/CIcon.vue'
import EntryEditor from './components/EntryEditor.vue'
import JournalView from './components/JournalView.vue'
import MonthView from './components/MonthView.vue'
import PeopleView from './components/PeopleView.vue'
import PhoneHead from './components/PhoneHead.vue'
import PlacesView from './components/PlacesView.vue'
import SearchView from './components/SearchView.vue'
import Wordmark from './components/Wordmark.vue'
import PersonaSwitcher from '@/suite/PersonaSwitcher.vue'
import type { Entry, JournalOptions } from './journal'
import { Journal } from './journal'
import { GEOCODER } from './geocode'
import type { WeatherService } from './weather'
import { WEATHER } from './weather'
import { MAP_STYLE } from './map'
import { isoDate } from './month'
import type { PhotoTools } from './photo'
import type { Painter } from './sample'
import { addSample } from './sample'

/** What Chronicle reads of the app's configuration: the service, and where the other parts live. */
export interface ChronicleConfig {
  issuer: string
  parts?: Partial<Record<string, string>>
  /** The MapLibre style of the street map. Absent: the drawn map only. */
  map?: string
  /** The Photon geocoder the Where field searches. Absent: no place search. */
  geocoder?: string
  /** Open-Meteo's APIs, for the weather of an entry. Absent: the person writes the weather. */
  weather?: WeatherService
}

const props = defineProps<{
  config: ChronicleConfig
  session: OAuthSession
  client: Client
  persona: { id: string, name?: string }
  /** For tests: the day Chronicle takes as today, the network, and stand-ins for the browser's drawing tools. */
  now?: Date
  fetch?: typeof fetch
  /** For tests: the network the Place field's geocoder is asked over. */
  geocoderFetch?: typeof fetch
  /** For tests: the network the weather lookup uses. */
  weatherFetch?: typeof fetch
  tools?: PhotoTools
  painter?: Painter
  /** For tests: where the device copies and the outbox are kept. */
  sync?: JournalOptions['sync']
}>()

type View = 'journal' | 'month' | 'places' | 'people' | 'search'

/** The connect flow of the app around Chronicle, when it runs in the suite (not in a test of Chronicle alone). */
const suite = inject(SUITE, undefined)
const journal = new Journal(props.client, {
  fetch: bearerFetch(props.session, props.config.issuer, props.fetch),
  onLost: () => suite?.lose(journal.state.entries.length > 0),
  ...(props.sync === undefined ? {} : { sync: props.sync }),
})
suite?.onDisconnect(() => journal.forget())
provide(MAP_STYLE, props.config.map)
provide(GEOCODER, props.config.geocoder)
provide(WEATHER, props.config.weather)
const state = journal.state
const today = isoDate(props.now ?? new Date())
const view = ref<View>('month')
const day = ref(today)
const entry = ref<string>()
const place = ref<string>()
const person = ref<string>()
/** The journal the Journal view shows, or every entry when none is picked. */
const shelf = ref<string>()
/** The entry being written or changed. A new one starts on `day`, in the journal `shelf`. */
const editing = ref<{ entry?: Entry, day?: string, shelf?: string } | undefined>()
const sampling = ref(false)
const failure = ref<string>()
const phone = ref(false)
const online = useOnline()
const tasksUrl = computed(() => (suite ? partHref(suite.config, 'tasks', suite.persona) : props.config.parts?.tasks))
const sample = computed(() => state.entries.some(e => e.body.sample))
/** The empty journal has its own Write the first entry button, so the + of every page waits until there is one. */
const empty = computed(() => !state.loaded || Boolean(state.failed) || (state.entries.length === 0 && view.value !== 'people'))
// Something written on this device is named by its address once the server has stored it. What is open stays open:
// the key the app holds follows.
watch(() => [state.entries, state.people, state.journals], () => {
  if (entry.value !== undefined) entry.value = journal.entryKey(entry.value)
  if (person.value !== undefined) person.value = journal.personKey(person.value)
  if (shelf.value !== undefined) shelf.value = journal.journalKey(shelf.value)
  const open = editing.value
  if (open?.entry) open.entry = journal.entry(open.entry.iri) ?? open.entry
  if (open?.shelf !== undefined) open.shelf = journal.journalKey(open.shelf)
})
/** The journal a new entry goes to: the one open in the Journal view, else Daily. */
const writeShelf = computed(() => (view.value === 'journal' ? shelf.value : undefined))
const writeLabel = computed(() => {
  const book = writeShelf.value === undefined ? undefined : state.journals.find(b => b.key === writeShelf.value)
  return book ? `Write an entry in ${book.title}` : 'Write an entry'
})

const NAV: { view: View, label: string, icon: 'journal' | 'month' | 'places' | 'people' | 'search' }[] = [
  { view: 'journal', label: 'Journal', icon: 'journal' },
  { view: 'month', label: 'Month', icon: 'month' },
  { view: 'places', label: 'Places', icon: 'places' },
  { view: 'people', label: 'People', icon: 'people' },
  { view: 'search', label: 'Search', icon: 'search' },
]

/** Starts a new entry from any page: on the day picked in Month, in the journal open in Journal, else today in Daily. */
function write() {
  editing.value = { day: view.value === 'month' ? day.value : undefined, shelf: writeShelf.value }
}

/** N starts an entry, unless the person is typing, a menu or the editor is open, or a modifier is held. */
function shortcut(event: KeyboardEvent) {
  if (event.key !== 'n' && event.key !== 'N') return
  if (event.repeat || event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented) return
  if (editing.value || !state.loaded || state.failed) return
  const target = event.target instanceof HTMLElement ? event.target : undefined
  if (target && (target.isContentEditable || target.closest('input, textarea, select, [role="menu"], [role="dialog"]'))) return
  event.preventDefault()
  write()
}

let media: MediaQueryList | undefined
const follow = () => { phone.value = media?.matches ?? false }
onMounted(() => {
  media = typeof window.matchMedia === 'function' ? window.matchMedia('(max-width: 760px)') : undefined
  follow()
  media?.addEventListener('change', follow)
  window.addEventListener('keydown', shortcut)
  openJournal()
})

/** Reads the journal. When the token is no longer accepted, the suite asks the person to connect again. */
function openJournal() {
  journal.open().catch((error: unknown) => {
    if (error instanceof LwsError && error.status === 401) suite?.lose(state.entries.length > 0)
  })
}
onBeforeUnmount(() => {
  clearTimeout(deletedTimer)
  media?.removeEventListener('change', follow)
  window.removeEventListener('keydown', shortcut)
  journal.close()
})

// Every page opens at its top. On a phone the list and an open entry share one page, so Back returns to where the list was.
let listAt = 0
watch([view, entry], ([nowView, now], [wasView, was]) => {
  if (nowView !== wasView) {
    listAt = 0
    void nextTick(() => window.scrollTo(0, 0))
  }
  else if (phone.value && nowView === 'journal' && (now === undefined) !== (was === undefined)) {
    if (now !== undefined) listAt = window.scrollY
    const top = now === undefined ? listAt : 0
    void nextTick(() => window.scrollTo(0, top))
  }
})

function open(iri: string) {
  entry.value = iri
  shelf.value = undefined
  view.value = 'journal'
}

function go(next: View) {
  if (next === 'journal') shelf.value = undefined
  // On a phone an open entry covers the journal: the Journal tab goes back to the list.
  if (next === 'journal' && phone.value && view.value === 'journal') entry.value = undefined
  view.value = next
}

/** Shows one journal's entries. */
function pick(key: string) {
  shelf.value = key
  entry.value = undefined
  view.value = 'journal'
}

function saved(stored: Entry) {
  editing.value = undefined
  if (shelf.value !== undefined && shelf.value !== stored.journal) shelf.value = stored.journal
  entry.value = stored.iri
  day.value = stored.day
}

/** The entry deleted last, with Undo, for a few seconds. Its photos stay in the persona, so all of it can come back. */
const deleted = shallowRef<Entry>()
let deletedTimer: ReturnType<typeof setTimeout> | undefined
function removed() {
  const last = editing.value?.entry
  editing.value = undefined
  entry.value = undefined
  clearTimeout(deletedTimer)
  deleted.value = last
  deletedTimer = setTimeout(() => { deleted.value = undefined }, 6000)
}
function undoDelete() {
  const last = deleted.value
  clearTimeout(deletedTimer)
  deleted.value = undefined
  if (last === undefined) return
  try {
    entry.value = journal.createEntry({ title: last.title, day: last.day, about: last.about, body: last.body, journal: last.journal }).iri
  }
  catch (error) {
    failure.value = error instanceof Error ? error.message : 'Chronicle could not bring the entry back.'
  }
}

async function trySample() {
  sampling.value = true
  failure.value = undefined
  try {
    await addSample(journal, props.painter, props.now)
  }
  catch (error) {
    failure.value = error instanceof Error ? error.message : 'Chronicle could not add the sample journal.'
  }
  finally {
    sampling.value = false
  }
}
</script>

<template>
  <div class="chronicle">
    <div class="c-layout">
      <nav class="c-sidebar" aria-label="Chronicle">
        <Wordmark />
        <PersonaSwitcher
          v-if="suite"
          class="c-switcher"
          :app-name="suite.part.name"
          :persona-name="persona.name ?? 'Your persona'"
          :lost="suite.lost"
          :offline="!online"
          @another="suite.another()"
          @manage="suite.manage()"
          @disconnect="suite.disconnect()"
        />
        <Button type="button" variant="default" size="lg" class="c-btn c-new rounded-full" aria-keyshortcuts="N" @click="write">
          <CIcon name="plus" :size="16" /> New entry <kbd class="c-key" aria-hidden="true">N</kbd>
        </Button>
        <button v-for="item in NAV" :key="item.view" type="button" class="c-nav" :aria-current="view === item.view ? 'page' : undefined" @click="go(item.view)">
          <CIcon :name="item.icon" /> {{ item.label }}
          <span v-if="item.view === 'journal' && state.entries.length" class="c-count">{{ state.entries.length }}</span>
          <span v-if="item.view === 'people' && state.people.length" class="c-count">{{ state.people.length }}</span>
        </button>
        <template v-if="state.loaded && state.entries.length">
          <h2 class="c-side-label">Journals</h2>
          <button v-for="book in state.journals" :key="book.key" type="button" class="c-nav c-shelf" :aria-current="view === 'journal' && shelf === book.key ? 'true' : undefined" @click="pick(book.key)">
            <span class="c-dot" :style="{ background: book.colour }" aria-hidden="true" /> {{ book.title }}
            <span class="c-count">{{ book.count }}</span>
          </button>
        </template>
        <div class="c-sidebar-foot">
          <div class="c-note-card">
            <strong>Your journal lives in your Hypersona</strong>
            Your to-dos and calendar events show on the day they belong to.
          </div>
        </div>
      </nav>

      <main class="c-main">
        <p v-if="sample" class="c-banner" role="note"><CIcon name="lock" :size="15" /> This is a sample journal. The people, places and pictures are made up.</p>
        <p v-if="failure" class="c-error" role="alert">{{ failure }}</p>
        <p v-if="suite?.lost" class="c-banner c-lost" role="alert">
          Chronicle lost its connection to your Hypersona. What you see may be out of date.
          <Button type="button" variant="default" size="lg" class="c-btn rounded-full" :disabled="suite.busy" @click="suite.connect()">Connect again</Button>
        </p>
        <p v-if="suite?.switchedTo" class="c-banner c-switched" role="status">Now working in {{ suite.switchedTo }}</p>

        <!-- The phone has no sidebar: until the journal has entries, its persona pill is here (the Journal view has its own). -->
        <PhoneHead v-if="phone && empty" class="c-main-head" />
        <p v-if="!state.loaded" class="c-muted" role="status">Opening your journal…</p>
        <div v-else-if="state.failed" class="c-empty">
          <h1 class="c-title">Chronicle could not open your journal</h1>
          <p>{{ state.failed }}</p>
          <div class="c-actions"><Button type="button" variant="default" size="lg" class="c-btn rounded-full" @click="openJournal">Try again</Button></div>
        </div>
        <div v-else-if="state.entries.length === 0 && view !== 'people'" class="c-empty">
          <h1 class="c-title">Your journal is empty</h1>
          <p>Write about your day with photos, the people you were with and where you were.</p>
          <div class="c-actions">
            <Button type="button" variant="default" size="lg" class="c-btn rounded-full" @click="editing = {}"><CIcon name="plus" :size="15" /> Write the first entry</Button>
            <Button type="button" variant="outline" size="lg" class="c-btn rounded-full" :disabled="sampling" @click="trySample">{{ sampling ? 'Adding the sample…' : 'Add a sample journal' }}</Button>
          </div>
        </div>
        <template v-else>
          <MonthView v-if="view === 'month'" v-model:day="day" :journal="journal" :today="today" :tasks-url="tasksUrl" @open="open" @place="place = $event; view = 'places'" />
          <JournalView v-else-if="view === 'journal'" v-model:selected="entry" v-model:shelf="shelf" :journal="journal" :today="today" :tasks-url="tasksUrl" :phone="phone" @write="write" @edit="editing = { entry: $event }" />
          <PlacesView v-else-if="view === 'places'" v-model:selected="place" :journal="journal" @open="open" />
          <PeopleView v-else-if="view === 'people'" v-model:selected="person" :journal="journal" @open="open" />
          <SearchView v-else :journal="journal" @open="open" />
        </template>
      </main>
    </div>

    <nav class="c-tabbar" aria-label="Chronicle">
      <button v-for="item in NAV.slice(0, 4)" :key="item.view" type="button" class="c-tab" :aria-current="view === item.view ? 'page' : undefined" @click="go(item.view)">
        <CIcon :name="item.icon" :size="22" /> {{ item.label }}
      </button>
      <!-- The + of every page, placed from the tab bar's top edge, so it clears the bar however tall the safe area makes it. -->
      <button v-if="!empty && !editing" type="button" class="c-fab" :aria-label="writeLabel" @click="write"><CIcon name="plus" :size="24" /></button>
    </nav>

    <EntryEditor v-if="editing" :journal="journal" :entry="editing.entry" :shelf="editing.entry ? shelf : editing.shelf" :day="editing.day" :today="today" :tools="tools" :fetch="geocoderFetch" :weather-fetch="weatherFetch" @saved="saved" @removed="removed" @close="editing = undefined" />
    <p v-if="deleted" class="c-toast" role="status">
      <span>Deleted “{{ deleted.title || 'Untitled entry' }}”</span>
      <button type="button" @click="undoDelete">Undo</button>
    </p>
  </div>
</template>

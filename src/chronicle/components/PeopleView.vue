<script setup lang="ts">
import { Button, buttonVariants } from '@/components/ui/button'
import { cn } from 'cn'
import { Input } from '@/components/ui/input'
import { computed, ref } from 'vue'
import type { Journal, Person } from '../journal'
import { counted, dayLong } from '../month'
import { parseVcards, toVcard } from '../vcard'
import CIcon from './CIcon.vue'
import PersonChip from './PersonChip.vue'
import PhotoImg from './PhotoImg.vue'

const props = defineProps<{ journal: Journal }>()
const emit = defineEmits<{ open: [entry: string] }>()
const selected = defineModel<string | undefined>('selected')

const adding = ref(false)
const name = ref('')
const busy = ref(false)
const message = ref<string>()
const people = computed(() => props.journal.state.people)
const person = computed(() => people.value.find(p => selected.value !== undefined && p.iri === props.journal.personKey(selected.value)))

function entriesWith(who: Person) {
  return props.journal.state.entries.filter(e => e.about.some(link => props.journal.person(link)?.iri === who.iri)).reverse()
}

async function add() {
  if (name.value.trim() === '') return
  busy.value = true
  message.value = undefined
  try {
    const added = await props.journal.addPerson({ name: name.value })
    name.value = ''
    adding.value = false
    selected.value = added.iri
  }
  catch (error) {
    message.value = error instanceof Error ? error.message : 'Chronicle could not add that person.'
  }
  finally {
    busy.value = false
  }
}

async function importCards(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  busy.value = true
  message.value = undefined
  try {
    const cards = parseVcards(await file.text())
    const known = new Set(people.value.map(p => p.name.toLowerCase()))
    const fresh = cards.filter(card => !known.has(card.name.toLowerCase()))
    for (const card of fresh) await props.journal.addPerson(card)
    message.value = `Added ${fresh.length} of ${cards.length} ${cards.length === 1 ? 'card' : 'cards'}${cards.length > fresh.length ? '. The others were already here' : ''}.`
  }
  catch (error) {
    message.value = error instanceof Error ? error.message : 'Chronicle could not read that file.'
  }
  finally {
    busy.value = false
  }
}

const card = computed(() => (person.value ? `data:text/vcard;charset=utf-8,${encodeURIComponent(toVcard(person.value))}` : undefined))
</script>

<template>
  <div class="c-people">
    <aside class="c-people-list" :class="{ 'has-person': person }">
      <div class="c-people-head">
        <h1 class="c-title">People</h1>
        <button type="button" class="c-add" aria-label="Add a person" @click="adding = !adding"><CIcon name="plus" :size="18" /></button>
      </div>
      <form v-if="adding" class="c-people-add" @submit.prevent="add">
        <Input v-model="name" class="c-field-input" aria-label="Name" placeholder="Name" autocomplete="off"/>
        <Button type="submit" variant="default" size="lg" class="c-btn rounded-full" :disabled="busy">Add</Button>
      </form>
      <label for="c-import-vcf" :class="cn(buttonVariants({ variant: 'ghost', size: 'lg' }), 'c-btn rounded-full c-import')"><CIcon name="upload" :size="15" /> Import a .vcf file<input id="c-import-vcf" type="file" accept=".vcf,text/vcard" hidden @change="importCards"></label>
      <p v-if="message" class="c-muted c-small" role="status">{{ message }}</p>
      <button v-for="who in people" :key="who.iri" type="button" class="c-person-row" :aria-current="who.iri === selected ? 'true' : undefined" @click="selected = who.iri">
        <PersonChip :name="who.name" />
        <span class="c-faint">{{ entriesWith(who).length }}</span>
      </button>
      <p v-if="people.length === 0" class="c-muted">Nobody here yet. Add the people you write about, or import a .vcf file from your contacts.</p>
    </aside>
    <section v-if="person" class="c-person">
      <Button type="button" variant="ghost" size="lg" class="c-btn rounded-full c-person-back" @click="selected = undefined"><CIcon name="back" :size="16" /> People</Button>
      <span class="c-eyebrow">{{ counted(entriesWith(person).length, 'entry', 'entries') }} together</span>
      <h2 class="c-title c-person-name">{{ person.name }}</h2>
      <p v-if="person.note" class="c-muted">{{ person.note }}</p>
      <div class="c-person-photos">
        <template v-for="entry in entriesWith(person).slice(0, 4)" :key="entry.iri">
          <button v-if="entry.body.photos[0]" type="button" class="c-photo-frame" @click="emit('open', entry.iri)"><PhotoImg :journal="journal" :iri="entry.body.photos[0].iri" /></button>
        </template>
      </div>
      <button v-for="entry in entriesWith(person)" :key="entry.iri" type="button" class="c-person-entry" @click="emit('open', entry.iri)">
        <span class="c-title">{{ entry.title || 'Untitled entry' }}</span>
        <span class="c-muted">{{ dayLong(entry.day) }}<template v-if="entry.body.place"> · {{ entry.body.place }}</template></span>
      </button>
      <Button as="a" variant="outline" size="lg" class="c-btn rounded-full c-person-card" :href="card" :download="`${person.name}.vcf`"><CIcon name="download" :size="15" /> Save as .vcf</Button>
      <p class="c-faint c-small">This record is a vCard person in your persona. Folio Docs can mention the same person.</p>
    </section>
  </div>
</template>

<style scoped>
.c-people { display: grid; grid-template-columns: 320px minmax(0, 1fr); gap: 32px; }
.c-people-list { display: grid; align-content: start; gap: 8px; }
.c-people-head { display: flex; align-items: center; justify-content: space-between; }
.c-people-head .c-title { font-size: 44px; }
.c-people-add { display: flex; gap: 8px; }
.c-import { justify-self: start; }
.c-person-row { all: unset; display: flex; align-items: center; justify-content: space-between; padding: 8px 10px; border-radius: 10px; cursor: pointer; }
.c-person-row:hover, .c-person-row[aria-current='true'] { background: var(--c-card); }
.c-person { display: grid; align-content: start; gap: 12px; max-width: 640px; }
.c-person-back { display: none; justify-self: start; }
.c-person-name { font-size: 52px; line-height: 1; }
.c-person-photos { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
.c-person-photos button { aspect-ratio: 1; padding: 0; border: 0; }
.c-person-entry { all: unset; display: grid; gap: 2px; padding: 8px 0; border-bottom: 1px solid var(--c-line); cursor: pointer; }
.c-person-entry .c-title { font-size: 22px; }
.c-person-card { justify-self: start; text-decoration: none; }
.c-small { margin: 0; font-size: 12px; }

@media (max-width: 760px) {
  .c-people { display: block; }
  .c-people-list.has-person { display: none; }
  .c-person-back { display: inline-flex; }
  .c-person-name { font-size: 40px; }
}
</style>

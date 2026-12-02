<script setup lang="ts">
import { Button } from '@/components/ui/button'
import { computed } from 'vue'
import type { Entry, Journal } from '../journal'
import { dayLong, dayTimeline } from '../month'
import CIcon from './CIcon.vue'
import PersonChip from './PersonChip.vue'
import PhotoImg from './PhotoImg.vue'

const props = defineProps<{ journal: Journal, entry: Entry, tasksUrl?: string, back?: boolean }>()
const emit = defineEmits<{ edit: [], back: [], open: [entry: string] }>()

const paragraphs = computed(() => props.entry.body.text.split(/\n{2,}/u).map(p => p.trim()).filter(Boolean))
const people = computed(() => props.entry.about.map(link => props.journal.person(link)).filter(p => p !== undefined))
const photos = computed(() => props.entry.body.photos)
const fromDay = computed(() => dayTimeline(props.entry.day, [], props.journal.state.events, props.journal.state.todos))
const also = computed(() => {
  const first = people.value[0]
  if (first === undefined) return undefined
  const together = props.journal.state.entries.filter(e => e.iri !== props.entry.iri && e.about.some(link => link === first.iri || link === first.record))
  return { person: first, entries: together.slice(-3).reverse(), count: together.length }
})
</script>

<template>
  <article class="c-entry">
    <div class="c-entry-top">
      <Button v-if="back" type="button" variant="ghost" size="lg" class="c-btn rounded-full" @click="emit('back')"><CIcon name="back" :size="16" /> Back</Button>
      <span class="c-eyebrow">{{ dayLong(entry.day) }}<template v-if="entry.body.time"> · {{ entry.body.time }}</template></span>
      <Button type="button" variant="outline" size="lg" class="c-btn rounded-full" @click="emit('edit')"><CIcon name="edit" :size="15" /> Edit</Button>
    </div>

    <div v-if="photos.length" class="c-mosaic" :class="`has-${Math.min(photos.length, 3)}`">
      <div v-for="photo in photos.slice(0, 3)" :key="photo.iri" class="c-photo-frame">
        <PhotoImg :journal="journal" :iri="photo.iri" :alt="photo.caption" />
      </div>
    </div>

    <h1 class="c-title c-entry-title">{{ entry.title || 'Untitled entry' }}</h1>
    <div class="c-meta c-entry-meta">
      <span v-if="entry.body.place"><CIcon name="places" :size="15" />{{ entry.body.place }}</span>
      <span v-if="entry.body.weather"><CIcon name="frost" :size="15" />{{ entry.body.weather }}</span>
      <PersonChip v-for="person in people" :key="person.iri" :name="person.name" />
    </div>
    <div class="c-entry-text">
      <p v-for="(paragraph, i) in paragraphs" :key="i">{{ paragraph }}</p>
    </div>

    <section v-if="fromDay.length" class="c-card c-from-day">
      <header><span class="c-eyebrow c-muted">From your day</span><span class="c-faint">Read from your calendar and Folio Tasks</span></header>
      <ul>
        <li v-for="moment in fromDay" :key="moment.kind === 'event' ? moment.event.iri : moment.kind === 'todo' ? moment.todo.iri : ''">
          <template v-if="moment.kind === 'todo'">
            <span class="c-ring" :class="{ 'is-done': moment.todo.done }" aria-hidden="true" />
            <span><strong>{{ moment.todo.name }}</strong><small>{{ moment.reason === 'done' ? 'Done' : 'Due this day' }} · Folio Tasks</small></span>
            <a v-if="tasksUrl" class="c-out" :href="tasksUrl" target="_blank" rel="noopener" :aria-label="`Open ${moment.todo.name} in Folio Tasks`"><CIcon name="out" :size="16" /></a>
          </template>
          <template v-else-if="moment.kind === 'event'">
            <span class="c-event-mark" aria-hidden="true"><CIcon name="calendar" :size="14" /></span>
            <span><strong>{{ moment.event.summary }}</strong><small>{{ [moment.time, moment.event.location, 'from your calendar'].filter(Boolean).join(' · ') }}</small></span>
          </template>
        </li>
      </ul>
    </section>

    <section v-if="also && also.count" class="c-also">
      <span class="c-eyebrow">Also with {{ also.person.name.split(' ')[0] }}</span>
      <button v-for="other in also.entries" :key="other.iri" type="button" class="c-also-row" @click="emit('open', other.iri)">
        <span class="c-title">{{ other.title || 'Untitled entry' }}</span>
        <span class="c-muted">{{ dayLong(other.day, false) }}</span>
      </button>
      <span class="c-faint">{{ also.count }} {{ also.count === 1 ? 'entry' : 'entries' }} together</span>
    </section>

    <p class="c-entry-foot c-faint"><CIcon name="lock" :size="14" /> This entry is a Markdown file in your persona. Chronicle shows your to-dos and does not change them.</p>
  </article>
</template>

<style scoped>
.c-entry { display: grid; gap: 18px; max-width: 680px; }
.c-entry-top { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.c-mosaic { display: grid; gap: 6px; height: 260px; }
.c-mosaic.has-2 { grid-template-columns: 2fr 1fr; }
.c-mosaic.has-3 { grid-template-columns: 2fr 1fr; grid-template-rows: 1fr 1fr; }
.c-mosaic.has-3 > :first-child { grid-row: span 2; }
.c-entry-title { font-size: 52px; line-height: 1.02; }
.c-entry-text { font-family: var(--f-text); font-size: 18px; line-height: 1.65; color: var(--c-ink); }
.c-entry-text p { margin: 0 0 14px; white-space: pre-line; }
.c-from-day { padding: 16px 18px; }
.c-from-day header { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 10px; margin-bottom: 8px; font-size: 12px; }
.c-from-day ul { display: grid; gap: 12px; margin: 0; padding: 0; list-style: none; }
.c-from-day li { display: grid; grid-template-columns: 22px 1fr auto; align-items: center; gap: 12px; }
.c-from-day strong { display: block; font-size: 15px; font-weight: 500; }
.c-from-day small { font-size: 13px; color: var(--c-muted); }
.c-ring { width: 20px; height: 20px; border: 1.5px dashed var(--c-faint); border-radius: 50%; }
.c-ring.is-done { border-style: solid; border-color: var(--c-tasks); background: var(--c-tasks); }
.c-event-mark { display: grid; width: 22px; height: 22px; place-items: center; border-radius: 6px; background: #fbe4d2; color: var(--c-calendar); }
.c-out { color: var(--c-faint); }
.c-also { display: grid; gap: 6px; }
.c-also-row { all: unset; display: flex; align-items: baseline; gap: 10px; cursor: pointer; }
.c-also-row .c-title { font-size: 20px; }
.c-also-row:hover .c-title { text-decoration: underline; text-decoration-thickness: 1px; }
.c-entry-foot { display: flex; align-items: center; gap: 6px; font-size: 12px; }

@media (max-width: 760px) {
  .c-mosaic { order: -1; margin: -20px -16px 0; height: 300px; gap: 3px; }
  .c-mosaic .c-photo-frame { border-radius: 0; }
  .c-entry-title { font-size: 36px; }
  .c-entry-text { font-size: 17px; }
}
</style>

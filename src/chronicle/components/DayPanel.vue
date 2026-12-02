<script setup lang="ts">
import { computed } from 'vue'
import type { Entry, Journal } from '../journal'
import { daySky, dayTimeline } from '../month'
import CIcon from './CIcon.vue'
import PhotoImg from './PhotoImg.vue'

// The right column of the desktop journal (frame 372:1070): the entry's day, its calendar and to-dos, and the person.
const props = defineProps<{ journal: Journal, entry: Entry, tasksUrl?: string }>()
const emit = defineEmits<{ open: [entry: string] }>()

const sky = computed(() => daySky(props.entry.day, props.journal.state.entries, props.entry))
/** "-2°" of "-2° and frost", shown large; the words after it, or the whole weather when it names no temperature. */
const degrees = computed(() => /^[-−+]?\d+(?:[.,]\d+)?°/u.exec(sky.value.weather ?? '')?.[0])
const words = computed(() => {
  const rest = (sky.value.weather ?? '').slice(degrees.value?.length ?? 0).replace(/^[\s,]*(?:and\s+)?/u, '').trim()
  return rest ? rest.charAt(0).toUpperCase() + rest.slice(1) : undefined
})
const moments = computed(() => dayTimeline(props.entry.day, [], props.journal.state.events, props.journal.state.todos))
const events = computed(() => moments.value.filter(m => m.kind === 'event'))
const todos = computed(() => moments.value.filter(m => m.kind === 'todo'))
const person = computed(() => props.entry.about.map(link => props.journal.person(link)).find(p => p !== undefined))
const together = computed(() => {
  const who = person.value
  if (!who) return []
  return props.journal.state.entries.filter(e => e.iri !== props.entry.iri && e.about.some(l => l === who.iri || l === who.record))
})
const photos = computed(() => together.value.flatMap(e => e.body.photos.map(p => ({ entry: e.iri, photo: p.iri }))).slice(-3).reverse())
</script>

<template>
  <aside class="c-dpanel">
    <span class="c-label">This day</span>
    <div v-if="sky.weather || sky.sunrise" class="c-weather">
      <span v-if="degrees" class="c-title">{{ degrees }}</span>
      <span>
        {{ words ?? (degrees ? 'As you wrote it' : 'Sunrise') }}
        <small>{{ [sky.sunrise ? (words || degrees ? `Sunrise ${sky.sunrise}` : sky.sunrise) : '', sky.town ?? sky.place].filter(Boolean).join(' · ') }}</small>
      </span>
    </div>
    <div v-for="m in events" :key="m.kind === 'event' ? m.event.iri : ''" class="c-dp-event">
      <span class="c-dp-mark" aria-hidden="true"><CIcon name="calendar" :size="14" /></span>
      <span v-if="m.kind === 'event'"><strong>{{ m.event.summary }}</strong><small>{{ [m.time, 'from your calendar'].filter(Boolean).join(' · ') }}</small></span>
    </div>

    <template v-if="todos.length">
      <span class="c-label">To-dos from Folio Tasks</span>
      <div v-for="m in todos" :key="m.kind === 'todo' ? m.todo.iri : ''" class="c-dp-todo">
        <template v-if="m.kind === 'todo'">
          <span class="c-ring" :class="{ 'is-done': m.todo.done }" aria-hidden="true" />
          <span><strong>{{ m.todo.name }}</strong><small>{{ m.reason === 'done' ? 'Done' : 'Due this day' }}</small></span>
          <a v-if="tasksUrl" :href="tasksUrl" target="_blank" rel="noopener" :aria-label="`Open ${m.todo.name} in Folio Tasks`"><CIcon name="out" :size="16" /></a>
        </template>
      </div>
      <p class="c-faint c-small">Ticking them off happens in Folio Tasks. Chronicle only shows them here.</p>
    </template>

    <template v-if="person && together.length">
      <span class="c-label">Also with {{ person.name.split(' ')[0] }}</span>
      <div v-if="photos.length" class="c-dp-photos">
        <button v-for="p in photos" :key="p.photo" type="button" class="c-photo-frame" @click="emit('open', p.entry)"><PhotoImg :journal="journal" :iri="p.photo" /></button>
      </div>
      <p class="c-faint c-small">{{ together.length }} {{ together.length === 1 ? 'entry' : 'entries' }} together</p>
    </template>
  </aside>
</template>

<style scoped>
.c-dpanel { display: grid; align-content: start; gap: 12px; }
.c-label { margin-top: 8px; font-size: 11px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: var(--c-faint); }
.c-weather { display: flex; align-items: center; gap: 14px; padding: 14px 16px; border-radius: 14px; background: #f6efe5; }
.c-weather .c-title { font-size: 40px; line-height: 1; }
.c-weather > span:last-child { min-width: 0; }
.c-weather small { display: block; overflow: hidden; color: var(--c-muted); font-size: 12px; white-space: nowrap; text-overflow: ellipsis; }
.c-dp-event, .c-dp-todo { display: grid; grid-template-columns: 22px 1fr auto; align-items: center; gap: 10px; }
.c-dp-event strong, .c-dp-todo strong { display: block; font-weight: 500; }
.c-dp-event small, .c-dp-todo small { font-size: 12px; color: var(--c-muted); }
.c-dp-mark { display: grid; width: 22px; height: 22px; place-items: center; border-radius: 6px; background: #fbe4d2; color: var(--c-calendar); }
.c-ring { width: 18px; height: 18px; border: 1.5px dashed var(--c-faint); border-radius: 50%; }
.c-ring.is-done { border-style: solid; border-color: var(--c-tasks); background: var(--c-tasks); }
.c-dp-todo a { color: var(--c-faint); }
.c-small { margin: 0; font-size: 12px; }
.c-dp-photos { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
.c-dp-photos button { height: 64px; padding: 0; border: 0; }
</style>

<script setup lang="ts">
import type { Journal } from '../journal'
import type { Moment } from '../month'
import PhotoImg from './PhotoImg.vue'

const props = defineProps<{ journal: Journal, moments: Moment[], today: boolean, tasksUrl?: string }>()
const emit = defineEmits<{ open: [entry: string] }>()

function withWhom(about: string[]): string | undefined {
  const names = about.map(link => props.journal.person(link)?.name.split(' ')[0]).filter(Boolean)
  return names.length ? `with ${names.join(' and ')}` : undefined
}

function entryLine(moment: Extract<Moment, { kind: 'entry' }>): string {
  const { body, about } = moment.entry
  const photos = body.photos.length === 0 ? undefined : `${body.photos.length} photo${body.photos.length === 1 ? '' : 's'}`
  return [body.place, photos, withWhom(about)].filter(Boolean).join(' · ')
}

function when(moment: Moment): string {
  if (moment.time) return moment.time
  if (moment.kind === 'event' && moment.until) return `Until ${moment.until}`
  if (moment.kind === 'todo') return props.today ? 'Today' : 'All day'
  return 'All day'
}

function key(moment: Moment): string {
  if (moment.kind === 'entry') return moment.entry.iri
  if (moment.kind === 'event') return moment.event.iri + moment.event.start
  return moment.todo.iri
}
</script>

<template>
  <ol class="c-timeline">
    <li v-for="moment in moments" :key="key(moment)" class="c-moment" :class="`is-${moment.kind}`">
      <span class="c-moment-time">{{ when(moment) }}</span>
      <span class="c-moment-rail" aria-hidden="true"><span class="c-moment-dot" /></span>
      <div v-if="moment.kind === 'entry'" class="c-moment-body">
        <span class="c-moment-kind">Journal</span>
        <button type="button" class="c-moment-entry" @click="emit('open', moment.entry.iri)">{{ moment.entry.title || 'Untitled entry' }}</button>
        <span class="c-moment-line">{{ entryLine(moment) }}</span>
      </div>
      <div v-else-if="moment.kind === 'event'" class="c-moment-body">
        <span class="c-moment-kind">Calendar</span>
        <span class="c-moment-name">{{ moment.event.summary }}</span>
        <span class="c-moment-line">{{ [moment.event.location, 'from your calendar'].filter(Boolean).join(' · ') }}</span>
      </div>
      <div v-else class="c-moment-body">
        <span class="c-moment-kind">Folio Tasks</span>
        <span class="c-moment-name" :class="{ 'is-done': moment.todo.done }">{{ moment.todo.name }}</span>
        <span class="c-moment-line">
          {{ moment.reason === 'done' ? 'Done' : today ? 'Due today' : 'Due' }} ·
          <a v-if="tasksUrl" :href="tasksUrl" target="_blank" rel="noopener">open in Folio Tasks</a>
          <template v-else>ticked off in Folio Tasks</template>
        </span>
      </div>
      <button v-if="moment.kind === 'entry' && moment.entry.body.photos[0]" type="button" class="c-moment-thumb c-photo-frame" :aria-label="`Open ${moment.entry.title}`" @click="emit('open', moment.entry.iri)">
        <PhotoImg :journal="journal" :iri="moment.entry.body.photos[0].iri" />
      </button>
    </li>
  </ol>
</template>

<style scoped>
.c-timeline { display: grid; margin: 0; padding: 0; list-style: none; }
.c-moment { display: grid; grid-template-columns: 46px 14px minmax(0, 1fr) auto; column-gap: 14px; min-height: 62px; }
.c-moment-time { padding-top: 2px; font-size: 13px; color: var(--c-muted); }
.c-moment-rail { display: grid; justify-items: center; grid-template-rows: 12px 1fr; }
.c-moment-dot { width: 12px; height: 12px; border-radius: 50%; background: var(--c-accent); }
.c-moment-rail::after { content: ''; width: 2px; margin-bottom: 4px; border-radius: 1px; background: var(--c-line); }
.c-moment:last-child .c-moment-rail::after { visibility: hidden; }
.is-event .c-moment-dot { background: var(--c-calendar); }
.is-todo .c-moment-dot { background: var(--c-tasks); }
.c-moment-body { display: grid; align-content: start; gap: 2px; padding-bottom: 14px; }
.c-moment-kind { font-size: 11px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: var(--c-accent-ink); }
.is-event .c-moment-kind { color: var(--c-calendar); }
.is-todo .c-moment-kind { color: var(--c-tasks); }
.c-moment-entry { all: unset; font-family: var(--f-title); font-size: 22px; line-height: 1.15; color: var(--c-ink); cursor: pointer; }
.c-moment-entry:hover { text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 3px; }
.c-moment-name { font-size: 15px; font-weight: 600; color: var(--c-ink); }
.c-moment-name.is-done { text-decoration: line-through; color: var(--c-muted); }
.c-moment-line { font-size: 13px; color: var(--c-muted); }
.c-moment-line a { color: inherit; text-underline-offset: 2px; }
.c-moment-thumb { width: 54px; height: 40px; padding: 0; border: 0; border-radius: 8px; }
</style>

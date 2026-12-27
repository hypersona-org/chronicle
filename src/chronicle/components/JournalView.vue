<script setup lang="ts">
import { computed } from 'vue'
import { excerpt } from '../entry-text'
import type { Entry, Journal } from '../journal'
import { NO_DATE, dayLong, dayOfMonth, dayTimeline, isoDate, monthName, parseDay, weekdayShort } from '../month'
import CIcon from './CIcon.vue'
import DayPanel from './DayPanel.vue'
import EntryView from './EntryView.vue'
import PersonChip from './PersonChip.vue'
import PhotoImg from './PhotoImg.vue'
import PhoneHead from './PhoneHead.vue'

const props = defineProps<{ journal: Journal, today: string, tasksUrl?: string, phone: boolean }>()
const emit = defineEmits<{ write: [], edit: [entry: Entry] }>()
const selected = defineModel<string | undefined>('selected')
/** The journal shown, or every entry when undefined. */
const shelf = defineModel<string | undefined>('shelf')

const book = computed(() => (shelf.value === undefined ? undefined : props.journal.journal(shelf.value)))
const heading = computed(() => book.value?.title ?? 'Journal')
const newest = computed(() => props.journal.state.entries.filter(e => book.value === undefined || e.journal === book.value.key).reverse())
const groups = computed(() => {
  const byMonth = new Map<string, Entry[]>()
  newest.value.forEach(entry => byMonth.set(entry.day.slice(0, 7), [...(byMonth.get(entry.day.slice(0, 7)) ?? []), entry]))
  // An entry without a date sorts first, so its group comes last, under "No date".
  return [...byMonth].map(([key, entries]) => ({ key, label: /^\d{4}-\d{2}$/u.test(key) ? `${monthName(Number(key.slice(5)))} ${key.slice(0, 4)}` : NO_DATE, entries }))
})
const current = computed(() => newest.value.find(e => selected.value !== undefined && e.iri === props.journal.entryKey(selected.value)) ?? (props.phone ? undefined : newest.value[0]))

/** This week, Monday first, for the strip above the phone's journal. */
const week = computed(() => {
  const today = parseDay(props.today)
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 6) % 7))
  return Array.from({ length: 7 }, (_, i) => {
    const date = isoDate(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i))
    return { date, letter: weekdayShort(date).charAt(0), written: props.journal.state.entries.some(e => e.day === date), day: parseDay(date).getDate() }
  })
})
const todays = computed(() => dayTimeline(props.today, [], props.journal.state.events, props.journal.state.todos))

function names(entry: Entry): string[] {
  return entry.about.map(link => props.journal.person(link)?.name).filter((n): n is string => n !== undefined)
}
</script>

<template>
  <!-- Phone: the journal as cards, an entry opens over it. -->
  <div v-if="phone" class="c-jphone">
    <EntryView v-if="current" :journal="journal" :entry="current" :tasks-url="tasksUrl" back @back="selected = undefined" @edit="emit('edit', current)" @open="selected = $event" />
    <template v-else>
      <PhoneHead />
      <h1 class="c-title c-jphone-title">{{ heading }}</h1>
      <div v-if="journal.state.journals.length > 1" class="c-shelves" role="group" aria-label="Journals">
        <button type="button" class="c-shelf-chip" :aria-pressed="shelf === undefined" @click="shelf = undefined">All</button>
        <button v-for="b in journal.state.journals" :key="b.key" type="button" class="c-shelf-chip" :aria-pressed="shelf === b.key" @click="shelf = b.key">
          <span class="c-dot" :style="{ background: b.colour }" aria-hidden="true" /> {{ b.title }}
        </button>
      </div>
      <ol class="c-week-strip" aria-label="This week">
        <li v-for="day in week" :key="day.date" :class="{ 'is-written': day.written, 'is-today': day.date === today }">
          <span>{{ day.letter }}</span>
          <span class="c-week-dot">{{ day.date === today ? day.day : day.written ? '✓' : '' }}</span>
        </li>
      </ol>
      <section v-if="todays.length" class="c-card c-today-card">
        <header><span class="c-eyebrow c-muted">From your day</span><span class="c-faint">Not in the journal yet</span></header>
        <ul>
          <li v-for="m in todays" :key="m.kind === 'todo' ? m.todo.iri : m.kind === 'event' ? m.event.iri + m.event.start : ''">
            <strong>{{ m.kind === 'todo' ? m.todo.name : m.kind === 'event' ? m.event.summary : '' }}</strong>
            <small>{{ m.kind === 'todo' ? (m.reason === 'done' ? 'Done · Folio Tasks' : 'Due today · Folio Tasks') : [m.time ?? (m.kind === 'event' && m.until && `Until ${m.until}`), 'Calendar'].filter(Boolean).join(' · ') }}</small>
          </li>
        </ul>
      </section>
      <article v-for="entry in newest" :key="entry.iri" class="c-card c-jcard">
        <button type="button" class="c-jcard-open" @click="selected = entry.iri">
          <span v-if="entry.body.photos.length" class="c-jcard-photos" :class="`has-${Math.min(entry.body.photos.length, 3)}`">
            <span v-for="photo in entry.body.photos.slice(0, 3)" :key="photo.iri"><PhotoImg :journal="journal" :iri="photo.iri" :alt="photo.caption" /></span>
          </span>
          <span class="c-jcard-body">
            <span class="c-eyebrow">{{ entry.day === today ? 'Today' : dayLong(entry.day, false) }}</span>
            <span class="c-title c-jcard-title">{{ entry.title || 'Untitled entry' }}</span>
            <span class="c-jcard-text">{{ excerpt(entry.body.text, 140) }}</span>
            <span class="c-meta">
              <PersonChip v-for="name in names(entry)" :key="name" :name="name" />
              <span v-if="entry.body.place"><CIcon name="places" :size="14" />{{ entry.body.place }}</span>
              <span v-if="entry.body.time" class="c-jcard-time">{{ entry.body.time }}</span>
            </span>
          </span>
        </button>
      </article>
    </template>
  </div>

  <!-- Desktop: the list, the entry, and its day. -->
  <div v-else class="c-jdesk">
    <aside class="c-jlist">
      <div class="c-jlist-head">
        <h1 class="c-title">{{ heading }}</h1>
        <button type="button" class="c-add" :aria-label="book ? `Write an entry in ${book.title}` : 'Write an entry'" @click="emit('write')"><CIcon name="plus" :size="18" /></button>
      </div>
      <p v-if="newest.length === 0" class="c-muted">No entries in {{ heading }} yet.</p>
      <section v-for="group in groups" :key="group.key">
        <h2 class="c-jlist-month">{{ group.label }}</h2>
        <button v-for="entry in group.entries" :key="entry.iri" type="button" class="c-jrow" :aria-current="current?.iri === entry.iri ? 'true' : undefined" @click="selected = entry.iri">
          <span class="c-jrow-date"><span class="c-eyebrow">{{ weekdayShort(entry.day) }}</span><span class="c-title">{{ dayOfMonth(entry.day) }}</span></span>
          <span class="c-jrow-words"><span class="c-title">{{ entry.title || 'Untitled entry' }}</span><span class="c-muted">{{ excerpt(entry.body.text, 70) }}</span></span>
          <span v-if="entry.body.photos[0]" class="c-jrow-photo c-photo-frame"><PhotoImg :journal="journal" :iri="entry.body.photos[0].iri" /></span>
        </button>
      </section>
    </aside>
    <main class="c-jread">
      <EntryView v-if="current" :journal="journal" :entry="current" :tasks-url="tasksUrl" @edit="emit('edit', current)" @open="selected = $event" />
    </main>
    <DayPanel v-if="current" class="c-jday" :journal="journal" :entry="current" :tasks-url="tasksUrl" @open="selected = $event" />
  </div>
</template>

<style scoped>
.c-jdesk { display: grid; grid-template-columns: 340px minmax(0, 1fr) 280px; min-height: 100dvh; margin: -28px -36px -40px; }
.c-jlist { padding: 28px 20px; border-right: 1px solid var(--c-line); background: var(--c-sidebar); }
.c-jlist-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 18px; }
.c-jlist-head .c-title { font-size: 36px; }
.c-jlist-month { margin: 14px 0 10px; font-size: 12px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: var(--c-faint); }
.c-jrow { all: unset; display: grid; grid-template-columns: 34px 1fr 64px; align-items: center; gap: 12px; width: 100%; margin-bottom: 8px; padding: 10px; border: 1px solid transparent; border-radius: 14px; cursor: pointer; box-sizing: border-box; }
.c-jrow:hover { background: #f4ece2; }
.c-jrow[aria-current='true'] { border-color: var(--c-line); background: var(--c-card); }
.c-jrow-date { display: grid; justify-items: center; }
.c-jrow-date .c-eyebrow { font-size: 10px; }
.c-jrow-date .c-title { font-size: 24px; line-height: 1; }
.c-jrow-words { display: grid; gap: 2px; font-size: 13px; }
.c-jrow-words .c-title { font-size: 19px; line-height: 1.15; }
.c-jrow-photo { width: 64px; height: 64px; }
.c-jread { padding: 32px 40px; }
.c-jday { padding: 28px 20px; border-left: 1px solid var(--c-line); }

.c-jphone-title { font-size: 44px; margin: 2px 0 10px; }
.c-shelves { display: flex; gap: 6px; margin: 0 -16px 14px; padding: 0 16px; overflow-x: auto; scrollbar-width: none; }
.c-shelf-chip { display: inline-flex; flex: none; align-items: center; gap: 6px; height: 30px; padding: 0 12px; border: 1px solid var(--c-line); border-radius: 999px; background: var(--c-card); color: var(--c-text); font-size: 13px; }
.c-shelf-chip[aria-pressed='true'] { border-color: transparent; background: var(--c-accent-soft); color: var(--c-accent-ink); font-weight: 600; }
.c-week-strip { display: grid; grid-template-columns: repeat(7, 1fr); margin: 0 0 18px; padding: 0; list-style: none; text-align: center; font-size: 12px; color: var(--c-faint); }
.c-week-strip li { display: grid; justify-items: center; gap: 4px; }
.c-week-dot { display: grid; width: 30px; height: 30px; place-items: center; border: 1px solid var(--c-line); border-radius: 50%; font-size: 12px; }
.is-written .c-week-dot { border-color: transparent; background: var(--c-accent-soft); color: var(--c-accent-ink); }
.is-today .c-week-dot { border-color: transparent; background: var(--c-accent-fill); color: #fff; font-weight: 700; }
.c-today-card { margin-bottom: 14px; padding: 14px 16px; }
.c-today-card header { display: flex; justify-content: space-between; margin-bottom: 8px; font-size: 11px; }
.c-today-card ul { display: grid; gap: 10px; margin: 0; padding: 0; list-style: none; }
.c-today-card strong { display: block; font-weight: 500; }
.c-today-card small { color: var(--c-muted); }
.c-jcard { margin-bottom: 14px; overflow: hidden; }
.c-jcard-open { all: unset; display: block; width: 100%; cursor: pointer; }
.c-jcard-photos { display: grid; height: 200px; gap: 3px; }
.c-jcard-photos.has-2 { grid-template-columns: 2fr 1fr; }
.c-jcard-photos.has-3 { grid-template-columns: 2fr 1fr; grid-template-rows: 1fr 1fr; }
.c-jcard-photos.has-3 > :first-child { grid-row: span 2; }
.c-jcard-photos > span { overflow: hidden; }
.c-jcard-body { display: grid; gap: 6px; padding: 14px 16px 16px; }
.c-jcard-title { font-size: 28px; line-height: 1.1; }
.c-jcard-text { font-family: var(--f-text); font-size: 15px; line-height: 1.5; color: var(--c-text); }
.c-jcard-time { margin-left: auto; }

@media (max-width: 1100px) {
  .c-jdesk { grid-template-columns: 300px minmax(0, 1fr); }
  .c-jday { display: none; }
}
</style>

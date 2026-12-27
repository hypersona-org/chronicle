<script setup lang="ts">
import { computed, ref } from 'vue'
import { SelectRoot, SelectTrigger } from 'reka-ui'
import { SelectContent, SelectItem } from '@/components/ui/select'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import type { Journal } from '../journal'
import { counted, daySky, dayTimeline, dayTitle, entriesByMonth, entriesInYear, happening, inMonth, monthName, monthStats, parseDay, pickableYears, places } from '../month'
import CalendarGrid from './CalendarGrid.vue'
import DayTimeline from './DayTimeline.vue'
import PlacesMap from './PlacesMap.vue'

const props = defineProps<{ journal: Journal, today: string, tasksUrl?: string }>()
const emit = defineEmits<{ open: [entry: string], place: [name: string] }>()
const day = defineModel<string>('day', { required: true })

const mode = ref<'timeline' | 'calendar' | 'map'>('calendar')
const shown = computed(() => parseDay(day.value))
const year = computed(() => shown.value.getFullYear())
const month = computed(() => shown.value.getMonth() + 1)
const state = computed(() => props.journal.state)
const stats = computed(() => monthStats(state.value.entries, state.value.people, year.value, month.value))
const monthPlaces = computed(() => places(state.value.entries.filter(entry => inMonth(entry.day, year.value, month.value))))
const moments = computed(() => dayTimeline(day.value, state.value.entries, state.value.events, state.value.todos))
/** "-2° and frost · sunrise 08:17", from the day's entries; the sunrise is worked out on this device. */
const sky = computed(() => {
  const { weather, sunrise } = daySky(day.value, state.value.entries)
  return [weather, sunrise ? `sunrise ${sunrise}` : undefined].filter(Boolean).join(' · ')
})

/** Every day of the month with something on it, newest first, for the Timeline view. */
const days = computed(() => {
  const all = new Set<string>()
  state.value.entries.forEach(entry => inMonth(entry.day, year.value, month.value) && all.add(entry.day))
  // The repeating events are worked out once for the month, not again for each day.
  const dates = [...all].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)).reverse()
  const events = dates.length ? happening(state.value.events, dates.at(-1)!, dates[0]!) : []
  return dates.map(date => ({ date, moments: dayTimeline(date, state.value.entries, events, state.value.todos) }))
})

/** The years and months the title offers to jump to, with how many entries each holds. */
const years = computed(() => pickableYears(state.value.entries, year.value, parseDay(props.today).getFullYear())
  .map(value => ({ value, entries: entriesInYear(state.value.entries, value) })))
const months = computed(() => entriesByMonth(state.value.entries, year.value)
  .map((entries, i) => ({ value: i + 1, name: monthName(i + 1), entries })))

function show(toYear: number, toMonth: number) {
  const next = new Date(toYear, toMonth - 1, 1)
  day.value = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-01`
}

function move(by: number) {
  show(year.value, month.value + by)
}
</script>

<template>
  <div class="c-month">
    <header class="c-month-head">
      <div>
        <div class="c-month-year">
          <button type="button" class="c-step" aria-label="Previous month" @click="move(-1)">‹</button>
          <SelectRoot :model-value="String(year)" @update:model-value="show(Number($event), month)">
            <SelectTrigger class="c-pick" :aria-label="`Year, ${year}`"><span class="c-eyebrow">{{ year }}</span><span class="c-pick-mark" aria-hidden="true">⌄</span></SelectTrigger>
            <SelectContent position="popper" align="start" class="c-pick-list">
              <SelectItem v-for="option in years" :key="option.value" :value="String(option.value)" :text-value="String(option.value)">
                {{ option.value }}<span v-if="option.entries" class="c-pick-count">{{ option.entries }}</span>
              </SelectItem>
            </SelectContent>
          </SelectRoot>
          <span class="c-eyebrow c-phone-only"> · {{ counted(stats.entries, 'entry', 'entries') }} · {{ counted(stats.photos, 'photo', 'photos') }}</span>
          <button type="button" class="c-step" aria-label="Next month" @click="move(1)">›</button>
        </div>
        <h1 class="c-title c-month-name">
          <SelectRoot :model-value="String(month)" @update:model-value="show(year, Number($event))">
            <SelectTrigger class="c-pick" :aria-label="`Month, ${monthName(month)} ${year}`">{{ monthName(month) }}</SelectTrigger>
            <SelectContent position="popper" align="start" class="c-pick-list">
              <SelectItem v-for="option in months" :key="option.value" :value="String(option.value)" :text-value="option.name">
                {{ option.name }}<span v-if="option.entries" class="c-pick-count">{{ option.entries }}</span>
              </SelectItem>
            </SelectContent>
          </SelectRoot>
        </h1>
      </div>
      <dl class="c-stats">
        <div><dt>{{ stats.entries === 1 ? 'entry' : 'entries' }}</dt><dd>{{ stats.entries }}</dd></div>
        <div><dt>{{ stats.photos === 1 ? 'photo' : 'photos' }}</dt><dd>{{ stats.photos }}</dd></div>
        <div><dt>{{ stats.places === 1 ? 'place' : 'places' }}</dt><dd>{{ stats.places }}</dd></div>
        <div v-if="stats.companion"><dt>with {{ stats.companion.person.name.split(' ')[0] }}</dt><dd>{{ stats.companion.count }}</dd></div>
      </dl>
      <Tabs v-model="mode" class="c-month-modes">
        <TabsList aria-label="Show the month as">
          <TabsTrigger value="timeline">Timeline</TabsTrigger>
          <TabsTrigger value="calendar">Calendar</TabsTrigger>
          <TabsTrigger value="map">Map</TabsTrigger>
        </TabsList>
      </Tabs>
    </header>

    <div v-if="mode === 'calendar'" class="c-month-body">
      <div class="c-month-left">
        <CalendarGrid class="c-card c-month-calendar" :journal="journal" :year="year" :month="month" :selected="day" :today="today" @select="day = $event" />
        <section class="c-day-sheet" aria-live="polite">
          <h2 class="c-day-title"><span class="c-title">{{ dayTitle(day) }}</span> <span v-if="sky" class="c-muted">{{ sky }}</span></h2>
          <DayTimeline v-if="moments.length" :journal="journal" :moments="moments" :today="day === today" :tasks-url="tasksUrl" @open="emit('open', $event)" />
          <p v-else class="c-muted">Nothing written, planned or due on this day.</p>
        </section>
      </div>
      <PlacesMap class="c-month-map" :journal="journal" :places="monthPlaces" :label="`Places in ${monthName(month)}`" @select="emit('place', $event)" />
    </div>

    <div v-else-if="mode === 'timeline'" class="c-month-timeline">
      <section v-for="group in days" :key="group.date" class="c-day-group">
        <h2 class="c-day-title"><span class="c-title">{{ dayTitle(group.date) }}</span></h2>
        <DayTimeline :journal="journal" :moments="group.moments" :today="group.date === today" :tasks-url="tasksUrl" @open="emit('open', $event)" />
      </section>
      <p v-if="days.length === 0" class="c-muted">No entries this month yet.</p>
    </div>

    <PlacesMap v-else class="c-month-bigmap" :journal="journal" :places="monthPlaces" :label="`Places in ${monthName(month)}`" @select="emit('place', $event)" />
  </div>
</template>

<style scoped>
.c-month-head { display: grid; grid-template-columns: auto auto 1fr auto; align-items: end; gap: 40px; margin-bottom: 22px; }
/* Above the month name, whose 96 px line would otherwise take the clicks meant for the year and the arrows. */
.c-month-year { position: relative; z-index: 1; display: flex; align-items: center; gap: 6px; }
.c-step { width: 22px; height: 22px; padding: 0; border: 0; border-radius: 6px; background: none; color: var(--c-faint); font-size: 18px; line-height: 1; }
.c-step:hover { background: #f1e9df; color: var(--c-ink); }
.c-pick { display: inline-flex; align-items: center; gap: 4px; margin: 0 -4px; padding: 0 4px; border: 0; border-radius: 8px; background: none; color: inherit; font: inherit; letter-spacing: inherit; text-transform: inherit; line-height: inherit; cursor: pointer; }
.c-pick:hover, .c-pick[data-state='open'] { background: #f1e9df; }
.c-pick:focus-visible { outline: 2px solid var(--c-accent); outline-offset: 2px; }
.c-pick-mark { font-size: 11px; line-height: 1; color: var(--c-accent-ink); transform: translateY(-2px); }
.c-month-name { font-size: 96px; line-height: 1; letter-spacing: -0.03em; }
.c-stats { display: flex; gap: 28px; margin: 0 0 4px; }
.c-stats > div { display: grid; }
.c-stats dt { order: 2; font-size: 13px; color: var(--c-muted); }
.c-stats dd { order: 1; margin: 0; font-family: var(--f-title); font-size: 36px; line-height: 1.15; }
.c-month-modes { grid-column: 4; align-self: start; margin-top: 54px; }
.c-month-body { display: grid; grid-template-columns: minmax(0, 560px) minmax(0, 1fr); gap: 24px; }
.c-month-left { display: grid; align-content: start; gap: 28px; }
.c-day-title { display: flex; align-items: baseline; gap: 10px; margin: 0 0 10px; font-weight: 400; font-size: 13px; }
.c-day-title .c-title { font-size: 32px; }
.c-month-map { align-self: start; height: 764px; }
.c-month-bigmap { min-height: 72vh; }
.c-month-timeline { display: grid; gap: 28px; max-width: 640px; }
.c-phone-only { display: none; }

@media (max-width: 1100px) {
  .c-month-head { grid-template-columns: auto 1fr; gap: 18px 32px; }
  .c-month-modes { grid-column: 1 / -1; margin-top: 0; justify-self: start; }
  .c-month-body { grid-template-columns: 1fr; }
  .c-month-map { height: 480px; }
}

@media (max-width: 760px) {
  .c-month-head { display: block; margin-bottom: 14px; }
  .c-month-name { font-size: 56px; }
  .c-stats, .c-month-modes, .c-month-map { display: none; }
  .c-phone-only { display: inline; }
  .c-month-calendar { border: 0; background: transparent; }
  .c-day-sheet { margin: 4px -16px 0; padding: 20px 20px 8px; border-radius: 24px 24px 0 0; background: var(--c-card); box-shadow: 0 -2px 12px rgb(30 27 24 / 5%); }
  .c-day-title .c-title { font-size: 28px; }
}
</style>

<style>
/* The picker lists open in a portal, outside this component's scope. */
.c-pick-list { width: auto; min-width: 180px; max-width: 280px; max-height: min(420px, var(--reka-select-content-available-height)); }
.c-pick-list [data-slot='select-item'] > span:last-child { flex: 1; justify-content: space-between; gap: 24px; }
.c-pick-list [data-position='popper'] { min-width: 0 !important; }
.c-pick-count { color: var(--c-faint); font-variant-numeric: tabular-nums; }
</style>

<script setup lang="ts">
import { computed } from 'vue'
import type { Journal } from '../journal'
import { dayMark, monthGrid } from '../month'
import PhotoImg from './PhotoImg.vue'

const props = defineProps<{ journal: Journal, year: number, month: number, selected: string, today: string }>()
const emit = defineEmits<{ select: [day: string] }>()

const weeks = computed(() => monthGrid(props.year, props.month))
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
</script>

<template>
  <div class="c-calendar" role="grid" aria-label="Days of the month">
    <div class="c-week c-weekdays" role="row">
      <span v-for="day in DAYS" :key="day" role="columnheader" :aria-label="day">{{ day }}</span>
    </div>
    <div v-for="(week, w) in weeks" :key="w" class="c-week" role="row">
      <template v-for="(cell, d) in week" :key="d">
        <span v-if="cell === null" role="gridcell" />
        <button
          v-else
          type="button"
          role="gridcell"
          class="c-day"
          :class="{ 'is-photo': dayMark(journal.state.entries, cell.date)?.kind === 'photo', 'is-future': cell.date > today }"
          :aria-selected="cell.date === selected"
          :aria-label="cell.date"
          @click="emit('select', cell.date)"
        >
          <!-- eslint-disable-next-line vue/valid-v-for -- a one-item list binds `mark`; the cell, not the mark, is the key -->
          <template v-for="mark in [dayMark(journal.state.entries, cell.date)]" :key="cell.date">
            <PhotoImg v-if="mark?.kind === 'photo'" :journal="journal" :iri="mark.photo" class="c-day-photo" />
            <span class="c-day-number">{{ cell.day }}</span>
            <span v-if="mark?.kind === 'words'" class="c-day-dot" aria-hidden="true" />
          </template>
        </button>
      </template>
    </div>
    <div class="c-legend">
      <span><span class="c-legend-photo" aria-hidden="true" />Entry with photos</span>
      <span><span class="c-legend-dot" aria-hidden="true" />Entry with words only</span>
    </div>
  </div>
</template>

<style scoped>
.c-calendar { display: grid; gap: 6px; padding: 21px; }
.c-week { display: grid; grid-template-columns: repeat(7, 1fr); gap: 8px; }
.c-weekdays span { font-size: 11px; font-weight: 500; letter-spacing: 0.06em; text-align: center; text-transform: uppercase; color: var(--c-faint); }
.c-day { position: relative; height: 44px; overflow: hidden; padding: 0; border: 0; border-radius: 8px; background: transparent; text-align: left; }
.c-day:hover { background: #f6efe6; }
.c-day-photo { position: absolute; inset: 0; }
.c-day-number { position: absolute; z-index: 2; top: 6px; left: 8px; font-size: 14px; font-weight: 500; color: var(--c-ink); }
.c-day.is-photo .c-day-number { color: #fff; font-weight: 600; text-shadow: 0 1px 2px rgb(0 0 0 / 30%); }
.c-day.is-future .c-day-number { color: var(--c-faint); }
.c-day-dot { position: absolute; top: 32px; left: calc(50% - 3px); width: 6px; height: 6px; border-radius: 50%; background: var(--c-accent); }
.c-day[aria-selected='true']::after { content: ''; position: absolute; inset: 0; z-index: 1; border: 3px solid var(--c-accent); border-radius: inherit; }
.c-day[aria-selected='true']:not(.is-photo) { background: var(--c-accent-soft); }
.c-legend { display: flex; gap: 16px; margin-top: 12px; font-size: 12px; color: var(--c-muted); }
.c-legend > span { display: inline-flex; align-items: center; gap: 6px; }
.c-legend-photo { width: 14px; height: 12px; border-radius: 3px; background: #93af74; }
.c-legend-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--c-accent); }

@media (max-width: 760px) {
  .c-calendar { padding: 0; }
  .c-week { gap: 4px; }
  .c-day { height: 48px; border-radius: 12px; }
  .c-day-number { top: 50%; left: 0; right: 0; transform: translateY(-50%); text-align: center; }
  .c-day.is-photo .c-day-number { top: 6px; left: 7px; right: auto; transform: none; font-size: 12px; }
  .c-day-dot { top: 36px; }
  .c-legend { display: none; }
}
</style>

<script setup lang="ts">
import { computed } from 'vue'
import type { Journal } from '../journal'
import { dayMark, monthGrid } from '../month'
import PhotoImg from './PhotoImg.vue'

const props = defineProps<{ journal: Journal, year: number, month: number, selected: string, today: string }>()
const emit = defineEmits<{ select: [day: string] }>()

// Each day carries its mark (a photo or a dot for words), read once per cell.
const weeks = computed(() => monthGrid(props.year, props.month)
  .map(week => week.map(cell => (cell === null ? null : { ...cell, mark: dayMark(props.journal.state.entries, cell.date) }))))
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
          :class="{ 'is-photo': cell.mark?.kind === 'photo', 'is-future': cell.date > today }"
          :aria-selected="cell.date === selected"
          :aria-label="cell.date"
          @click="emit('select', cell.date)"
        >
          <PhotoImg v-if="cell.mark?.kind === 'photo'" :journal="journal" :iri="cell.mark.photo" class="c-day-photo" />
          <span class="c-day-number">{{ cell.day }}</span>
          <span v-if="cell.mark?.kind === 'words'" class="c-day-dot" aria-hidden="true" />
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
/* On a photo the number has its own light ground, so it reads on any picture. */
.c-day.is-photo .c-day-number { top: 4px; left: 4px; min-width: 22px; padding: 0 5px; border-radius: 7px; background: rgb(255 255 255 / 90%); font-size: 12px; font-weight: 600; line-height: 18px; text-align: center; }
.c-day.is-future .c-day-number { color: var(--c-faint); }
.c-day-dot { position: absolute; top: 32px; left: calc(50% - 3px); width: 6px; height: 6px; border-radius: 50%; background: var(--c-accent); }
.c-day[aria-selected='true']::after { content: ''; position: absolute; inset: 0; z-index: 1; border: 3px solid var(--c-accent); border-radius: inherit; }
.c-day[aria-selected='true']:not(.is-photo) { background: var(--c-accent-soft); }
.c-legend { display: flex; gap: 16px; margin-top: 12px; font-size: 12px; color: var(--c-muted); }
.c-legend > span { display: inline-flex; align-items: center; gap: 6px; }
.c-legend-photo { width: 14px; height: 12px; border-radius: 3px; background: radial-gradient(ellipse 12px 7px at 4px 12px, #93af74 97%, transparent), #bcd5e5; }
.c-legend-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--c-accent); }

@media (max-width: 760px) {
  .c-calendar { padding: 0; }
  .c-week { gap: 4px; }
  .c-day { height: 48px; border-radius: 12px; }
  .c-day-number { top: 50%; left: 0; right: 0; transform: translateY(-50%); text-align: center; }
  .c-day.is-photo .c-day-number { right: auto; transform: none; }
  .c-day-dot { top: 36px; }
  .c-legend { display: none; }
}
</style>

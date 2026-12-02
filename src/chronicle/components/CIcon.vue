<script setup lang="ts">
// Line icons at 18 px, drawn for Chronicle's frames.
const props = withDefaults(defineProps<{ name: keyof typeof PATHS, size?: number }>(), { size: 18 })
</script>

<script lang="ts">
const PATHS = {
  journal: 'M3 5.5C5.5 4.5 8 4.5 12 6.5c4-2 6.5-2 9-1V19c-2.5-1-5-1-9 1-4-2-6.5-2-9-1V5.5ZM12 6.5V20',
  month: 'M4 6.5h16V20H4V6.5ZM4 10.5h16M8 4v4M16 4v4',
  places: 'M12 21s-6.5-6.1-6.5-11a6.5 6.5 0 0 1 13 0c0 4.9-6.5 11-6.5 11Zm0-8.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z',
  people: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5M16 4.5a3.3 3.3 0 0 1 0 6.3M18 14.8c2 .7 3.2 2.4 3.5 5.2',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM15.5 15.5 20 20',
  plus: 'M12 5v14M5 12h14',
  back: 'M15 5l-7 7 7 7',
  edit: 'M4 20h4L19 9l-4-4L4 16v4ZM13.5 6.5l4 4',
  out: 'M8 16 16 8M9 8h7v7',
  frost: 'M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9M10 4.5l2 1.5 2-1.5M10 19.5l2-1.5 2 1.5',
  calendar: 'M4 6.5h16V20H4V6.5ZM4 10.5h16M8 4v4M16 4v4M8 14h3',
  lock: 'M6.5 11h11v9h-11v-9ZM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  photo: 'M4 6h16v13H4V6Zm0 10 4.5-4.5L13 16m-2-2 3-3 6 6M15.5 9.5h.01',
  download: 'M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 20h14',
  upload: 'M12 20V9m0 0-4.5 4.5M12 9l4.5 4.5M5 4h14',
  close: 'M6 6l12 12M18 6 6 18',
  trash: 'M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13',
} as const
</script>

<template>
  <svg class="c-icon" :width="props.size" :height="props.size" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path :d="PATHS[props.name]" />
  </svg>
</template>

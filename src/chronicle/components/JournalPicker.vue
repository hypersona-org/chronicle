<script setup lang="ts">
import { computed } from 'vue'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import type { JournalFolder } from '../journal'

// The journal an entry goes in, at the top of the editor (Figma v68 516:9684 and 520:9684): the journal's tile, its
// name and a chevron, opening a menu of the journals with their counts, and New journal.
const props = defineProps<{ journals: JournalFolder[], newKey: string }>()
const book = defineModel<string>({ required: true })

const current = computed(() => props.journals.find(j => j.key === book.value))
const tint = (colour: string) => `color-mix(in srgb, ${colour} 16%, white)`
const count = (n: number) => (n === 1 ? '1 entry' : `${n} entries`)
</script>

<template>
  <DropdownMenu>
    <DropdownMenuTrigger as-child>
      <button type="button" class="c-jpick" :aria-label="`Journal: ${current?.title ?? 'a new journal'}`">
        <span class="c-jtile" :style="current ? { background: tint(current.colour), color: current.colour } : undefined" aria-hidden="true">
          <svg v-if="current" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 7v14" /><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z" /></svg>
          <svg v-else width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 12h14" /><path d="M12 5v14" /></svg>
        </span>
        <span class="c-jpick-name">{{ current?.title ?? 'New journal' }}</span>
        <svg class="c-jpick-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="start" :side-offset="6" class="c-jmenu">
      <DropdownMenuLabel class="c-jmenu-label">Write in</DropdownMenuLabel>
      <DropdownMenuItem v-for="j in journals" :key="j.key" class="c-jmenu-row" :data-current="j.key === book ? 'true' : undefined" @select="book = j.key">
        <span class="c-jtile" :style="{ background: tint(j.colour), color: j.colour }" aria-hidden="true">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 7v14" /><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z" /></svg>
        </span>
        <span class="c-jmenu-words"><strong>{{ j.title }}</strong><small>{{ count(j.count) }}</small></span>
        <svg v-if="j.key === book" class="c-jmenu-check" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-label="Chosen"><path d="M20 6 9 17l-5-5" /></svg>
      </DropdownMenuItem>
      <DropdownMenuSeparator class="c-jmenu-sep" />
      <DropdownMenuItem class="c-jmenu-row" @select="book = newKey">
        <span class="c-jtile is-new" aria-hidden="true">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 12h14" /><path d="M12 5v14" /></svg>
        </span>
        <span class="c-jmenu-words"><strong class="is-plain">New journal</strong></span>
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
</template>

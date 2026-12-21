<script setup lang="ts">
import { Input } from '@/components/ui/input'
import { computed, onMounted, ref } from 'vue'
import { excerpt } from '../entry-text'
import type { Journal } from '../journal'
import { dayLong } from '../month'

const props = defineProps<{ journal: Journal }>()
const emit = defineEmits<{ open: [entry: string] }>()
const query = ref('')
const field = ref<{ $el: HTMLInputElement }>()
onMounted(() => field.value?.$el.focus())

const found = computed(() => {
  const words = query.value.toLowerCase().split(/\s+/u).filter(Boolean)
  if (words.length === 0) return []
  return [...props.journal.state.entries].reverse().filter(entry => {
    const people = entry.about.map(link => props.journal.person(link)?.name ?? '').join(' ')
    const haystack = `${entry.title} ${entry.body.text} ${entry.body.place ?? ''} ${people}`.toLowerCase()
    return words.every(word => haystack.includes(word))
  })
})
</script>

<template>
  <div class="c-search">
    <h1 class="c-title">Search</h1>
    <Input ref="field" v-model="query" class="c-field-input" type="search" aria-label="Search your journal" placeholder="Words, places or people"/>
    <p v-if="query && found.length === 0" class="c-muted">Nothing in your journal matches.</p>
    <button v-for="entry in found" :key="entry.iri" type="button" class="c-search-row" @click="emit('open', entry.iri)">
      <span class="c-eyebrow">{{ dayLong(entry.day) }}</span>
      <span class="c-title">{{ entry.title || 'Untitled entry' }}</span>
      <span class="c-muted">{{ excerpt(entry.body.text, 140) }}</span>
    </button>
  </div>
</template>

<style scoped>
.c-search { display: grid; gap: 12px; max-width: 640px; }
.c-search > .c-title { font-size: 44px; }
.c-search-row { all: unset; display: grid; gap: 2px; padding: 12px 0; border-bottom: 1px solid var(--c-line); cursor: pointer; }
.c-search-row .c-title { font-size: 24px; }
</style>

<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import type { Journal } from '../journal'

// A photo from the persona: read with the app's token and shown from a browser address.
const props = defineProps<{ journal: Journal, iri: string, alt?: string }>()
const src = ref<string>()
const failed = ref(false)

async function load() {
  failed.value = false
  try {
    src.value = await props.journal.image(props.iri)
  }
  catch {
    failed.value = true
  }
}

onMounted(load)
watch(() => props.iri, load)
</script>

<template>
  <img v-if="src" class="c-photo" :src="src" :alt="alt ?? ''" draggable="false">
  <span v-else class="c-photo" :class="{ 'is-failed': failed }" role="img" :aria-label="failed ? 'Photo could not be read' : 'Photo loading'" />
</template>

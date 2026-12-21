<script setup lang="ts">
import { inject } from 'vue'
import { useOnline } from '@vueuse/core'
import Wordmark from './Wordmark.vue'
import PersonaSwitcher from '@/suite/PersonaSwitcher.vue'
import { SUITE } from '@/suite/suite'

// The phone header (Figma v68, frame F): the small wordmark and the persona pill, which opens the same menu as Folio's
// (Switch persona, Manage, Disconnect). The phone has no sidebar, so every page without its own header shows this one.
const suite = inject(SUITE, undefined)
const online = useOnline()
</script>

<template>
  <div class="c-phone-head">
    <Wordmark small />
    <PersonaSwitcher
      v-if="suite"
      compact
      :app-name="suite.part.name"
      :persona-name="suite.persona.name ?? 'Your persona'"
      :lost="suite.lost"
      :offline="!online"
      @another="suite.another()"
      @manage="suite.manage()"
      @disconnect="suite.disconnect()"
    />
  </div>
</template>

<style scoped>
.c-phone-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
</style>

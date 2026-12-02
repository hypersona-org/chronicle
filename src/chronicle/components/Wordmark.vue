<script setup lang="ts">
defineProps<{ small?: boolean }>()
</script>

<template>
  <div class="c-wordmark" :class="{ 'is-small': small }">
    <!-- The sun on the horizon (sheet 372:10). -->
    <svg :width="small ? 22 : 34" :height="small ? 14 : 21" viewBox="0 0 34 21" aria-hidden="true">
      <path d="M4 17a13 13 0 0 1 26 0Z" fill="currentColor" />
      <rect x="0" y="18" width="34" height="2.5" rx="1.25" fill="#1e1b18" />
    </svg>
    <span class="c-wordmark-name">Chronicle</span>
  </div>
</template>

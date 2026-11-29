<template>
  <RouterView />
  <ToastHost />
</template>

<script setup>
import { onMounted } from 'vue'
import { useUiStore } from './stores/ui.js'
import ToastHost from './components/ToastHost.vue'

const ui = useUiStore()

onMounted(() => {
  ui.initTheme()
})
</script>

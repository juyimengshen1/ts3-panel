<template>
  <svg
    class="app-icon"
    :width="px"
    :height="px"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    :stroke-width="strokeWidth"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <template v-for="(d, i) in paths" :key="i">
      <path v-if="!d.circle" :d="d.d" />
      <circle v-else :cx="d.cx" :cy="d.cy" :r="d.r" />
    </template>
  </svg>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  name: { type: String, default: '' },
  size: { type: [Number, String], default: 18 },
})

// 内置 inline SVG 图标表（不引第三方图标库）
const ICONS = {
  dashboard: ['M3 13h8V3H3v10Zm10 8h8V11h-8v10ZM3 21h8v-6H3v6Zm10-12h8V3h-8v6Z'],
  box: ['M21 8l-9-5-9 5v8l9 5 9-5V8Z', 'M3 8l9 5 9-5', 'M12 13v8'],
  sliders: ['M4 21v-7', 'M4 10V3', 'M12 21v-9', 'M12 8V3', 'M20 21v-5', 'M20 12V3', 'M1 14h6', 'M9 8h6', 'M17 16h6'],
  list: ['M8 6h13', 'M8 12h13', 'M8 18h13', 'M3 6h.01', 'M3 12h.01', 'M3 18h.01'],
  logout: ['M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4', 'M16 17l5-5-5-5', 'M21 12H9'],
  login: ['M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4', 'M10 17l5-5-5-5', 'M15 12H3'],
  sun: [
    { circle: true, cx: 12, cy: 12, r: 4 },
    'M12 2v2', 'M12 20v2', 'M4.9 4.9l1.4 1.4', 'M17.7 17.7l1.4 1.4',
    'M2 12h2', 'M20 12h2', 'M4.9 19.1l1.4-1.4', 'M17.7 6.3l1.4-1.4',
  ],
  moon: ['M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z'],
  menu: ['M3 6h18', 'M3 12h18', 'M3 18h18'],
  close: ['M18 6 6 18', 'M6 6l12 12'],
  refresh: ['M21 12a9 9 0 1 1-3-6.7', 'M21 3v6h-6'],
  play: ['M6 4l14 8-14 8V4Z'],
  stop: ['M6 6h12v12H6z'],
  restart: ['M3 12a9 9 0 1 0 9-9', 'M3 3v6h6'],
  search: [{ circle: true, cx: 11, cy: 11, r: 7 }, 'M20 20l-3.5-3.5'],
  download: ['M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', 'M7 10l5 5 5-5', 'M12 15V3'],
  user: [{ circle: true, cx: 12, cy: 8, r: 4 }, 'M4 21a8 8 0 0 1 16 0'],
  users: [
    { circle: true, cx: 9, cy: 8, r: 3.5 },
    'M2 21a7 7 0 0 1 14 0',
    'M17 4.5a3.5 3.5 0 0 1 0 7',
    'M18 21a6 6 0 0 0-2-4.5',
  ],
  activity: ['M22 12h-4l-3 9L9 3l-3 9H2'],
  server: [
    'M4 4h16v6H4z', 'M4 14h16v6H4z',
    'M7 7h.01', 'M7 17h.01',
  ],
  shield: ['M12 3l8 3v6c0 5-3.4 8-8 9-4.6-1-8-4-8-9V6l8-3Z', 'M9 12l2 2 4-4'],
  trash: ['M3 6h18', 'M8 6V4h8v2', 'M19 6l-1 14H6L5 6', 'M10 11v6', 'M14 11v6'],
  plus: ['M12 5v14', 'M5 12h14'],
  edit: ['M11 4H4v16h16v-7', 'M18.5 2.5a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5Z'],
  check: ['M20 6 9 17l-5-5'],
  warning: ['M12 3 2 21h20L12 3Z', 'M12 9v5', 'M12 17h.01'],
  'chevron-left': ['M15 18l-6-6 6-6'],
  'chevron-right': ['M9 18l6-6-6-6'],
  'chevron-down': ['M6 9l6 6 6-6'],
  x: ['M18 6 6 18', 'M6 6l12 12'],
  clock: [{ circle: true, cx: 12, cy: 12, r: 9 }, 'M12 7v5l3 2'],
  cpu: ['M6 6h12v12H6z', 'M9 2v4', 'M15 2v4', 'M9 18v4', 'M15 18v4', 'M2 9h4', 'M2 15h4', 'M18 9h4', 'M18 15h4'],
  mic: ['M12 2a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V5a3 3 0 0 1 3-3Z', 'M5 11a7 7 0 0 0 14 0', 'M12 18v4'],
  volume: ['M11 5 6 9H2v6h4l5 4V5Z', 'M16 9a4 4 0 0 1 0 6'],
  database: ['M12 3c4.4 0 8 1.3 8 3s-3.6 3-8 3-8-1.3-8-3 3.6-3 8-3Z', 'M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6', 'M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3'],
}

const paths = computed(() => {
  const def = ICONS[props.name] || ICONS.box
  return def.map((item) => (typeof item === 'string' ? { d: item } : item))
})

const px = computed(() => {
  const n = Number(props.size)
  return Number.isFinite(n) && n > 0 ? n : 18
})

const strokeWidth = computed(() => (px.value <= 13 ? 2.2 : px.value <= 17 ? 1.9 : 1.7))
</script>

<style scoped>
.app-icon {
  flex-shrink: 0;
  display: block;
}
</style>

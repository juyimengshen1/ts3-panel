<template>
  <svg
    v-if="hasData"
    class="sparkline"
    :viewBox="`0 0 ${W} ${H}`"
    :height="height"
    preserveAspectRatio="none"
    aria-hidden="true"
  >
    <defs>
      <linearGradient :id="gradId" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" :stop-color="color" stop-opacity="0.32" />
        <stop offset="100%" :stop-color="color" stop-opacity="0" />
      </linearGradient>
    </defs>
    <path v-if="filled" :d="areaPath" :fill="`url(#${gradId})`" stroke="none" />
    <path
      :d="linePath"
      fill="none"
      :stroke="color"
      stroke-width="1.6"
      stroke-linecap="round"
      stroke-linejoin="round"
      vector-effect="non-scaling-stroke"
    />
  </svg>
  <div v-else class="sparkline sparkline--empty" :style="{ height: height + 'px' }"></div>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  points: { type: Array, default: () => [] },
  color: { type: String, default: 'currentColor' },
  height: { type: Number, default: 32 },
  filled: { type: Boolean, default: false },
})

const W = 100
const H = 30
const PAD = 2

let idSeq = 0
const gradId = `spark-${Date.now().toString(36)}-${++idSeq}`

const nums = computed(() =>
  props.points.map((p) => (typeof p === 'object' && p !== null ? Number(p.y ?? p.value ?? 0) : Number(p))).filter((n) => Number.isFinite(n)),
)

const hasData = computed(() => nums.value.length >= 2)

const scaled = computed(() => {
  const arr = nums.value
  const n = arr.length
  const min = Math.min(...arr)
  const max = Math.max(...arr)
  const span = max - min || 1
  const innerH = H - PAD * 2
  return arr.map((v, i) => {
    const x = n === 1 ? 0 : (i / (n - 1)) * W
    const y = PAD + innerH - ((v - min) / span) * innerH
    return [x, y]
  })
})

const linePath = computed(() => {
  const pts = scaled.value
  if (!pts.length) return ''
  return pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`).join(' ')
})

const areaPath = computed(() => {
  const pts = scaled.value
  if (!pts.length) return ''
  const first = pts[0]
  const last = pts[pts.length - 1]
  return `${linePath.value} L${last[0].toFixed(2)},${H} L${first[0].toFixed(2)},${H} Z`
})
</script>

<style scoped>
.sparkline {
  display: block;
  width: 100%;
  overflow: visible;
}

.sparkline--empty {
  width: 100%;
  border-radius: var(--radius-sm);
  background: var(--color-surface-2);
}
</style>

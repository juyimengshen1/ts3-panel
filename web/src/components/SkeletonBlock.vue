<template>
  <div class="skeleton-block" :style="{ minHeight: height }">
    <div
      v-for="i in rows"
      :key="i"
      class="skeleton-block__line"
      :style="{ width: widthOf(i) }"
    ></div>
  </div>
</template>

<script setup>
defineProps({
  rows: { type: Number, default: 3 },
  height: { type: String, default: '' },
})

function widthOf(i) {
  // 最后一两行短一点，看起来更像真实文本
  const tail = [92, 86, 78, 96, 88, 74]
  return tail[(i - 1) % tail.length] + '%'
}
</script>

<style scoped>
.skeleton-block {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: var(--space-1) 0;
}

.skeleton-block__line {
  height: 13px;
  border-radius: var(--radius-pill);
  background: linear-gradient(
    90deg,
    var(--color-surface-2) 25%,
    var(--color-surface-3) 50%,
    var(--color-surface-2) 75%
  );
  background-size: 200% 100%;
  animation: shimmer 1.4s infinite linear;
}

@keyframes shimmer {
  from {
    background-position: 200% 0;
  }
  to {
    background-position: -200% 0;
  }
}
</style>

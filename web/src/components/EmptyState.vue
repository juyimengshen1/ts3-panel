<template>
  <div class="empty-state">
    <div class="empty-state__icon">
      <AppIcon :name="icon || 'box'" :size="22" />
    </div>
    <div class="empty-state__title">{{ title }}</div>
    <p v-if="description" class="empty-state__desc">{{ description }}</p>
    <div v-if="$slots.default" class="empty-state__action">
      <slot />
    </div>
  </div>
</template>

<script setup>
import AppIcon from './AppIcon.vue'

defineProps({
  icon: { type: String, default: 'box' },
  title: { type: String, default: '暂无数据' },
  description: { type: String, default: '' },
})
</script>

<style scoped>
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  padding: var(--space-7) var(--space-4);
  text-align: center;
}

.empty-state__icon {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border-radius: var(--radius-md);
  background: var(--color-surface-2);
  color: var(--color-text-muted);
}

.empty-state__title {
  font-size: 13.5px;
  font-weight: 560;
  color: var(--color-text);
}

.empty-state__desc {
  max-width: 320px;
  font-size: 12px;
  color: var(--color-text-muted);
  line-height: 1.6;
}

.empty-state__action {
  margin-top: var(--space-1);
}
</style>

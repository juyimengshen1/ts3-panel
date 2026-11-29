<template>
  <section class="panel-card" :class="{ 'panel-card--dense': dense, 'panel-card--scroll': scroll }">
    <header v-if="title || $slots.actions" class="panel-card__head">
      <div class="panel-card__titles">
        <h2 v-if="title" class="panel-card__title">{{ title }}</h2>
        <p v-if="subtitle" class="panel-card__subtitle">{{ subtitle }}</p>
      </div>
      <div v-if="$slots.actions" class="panel-card__actions">
        <slot name="actions" />
      </div>
    </header>

    <div v-if="loading" class="panel-card__body">
      <SkeletonBlock :rows="4" />
    </div>
    <div v-else class="panel-card__body">
      <slot />
    </div>

    <footer v-if="$slots.footer" class="panel-card__footer">
      <slot name="footer" />
    </footer>
  </section>
</template>

<script setup>
import SkeletonBlock from './SkeletonBlock.vue'

defineProps({
  title: { type: String, default: '' },
  subtitle: { type: String, default: '' },
  loading: { type: Boolean, default: false },
  dense: { type: Boolean, default: false },
  scroll: { type: Boolean, default: false },
})
</script>

<style scoped>
.panel-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-sm);
  overflow: hidden;
}

.panel-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-4) var(--space-5) var(--space-3);
  border-bottom: 1px solid var(--color-border);
}

.panel-card--dense .panel-card__head {
  padding: var(--space-3) var(--space-4) var(--space-2);
}

.panel-card__titles {
  min-width: 0;
}

.panel-card__title {
  font-size: 14px;
  font-weight: 620;
  letter-spacing: -0.1px;
  color: var(--color-text);
}

.panel-card__subtitle {
  margin-top: 2px;
  font-size: 11.5px;
  color: var(--color-text-muted);
}

.panel-card__actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-shrink: 0;
}

.panel-card__body {
  flex: 1 1 auto;
  min-width: 0;
  padding: var(--space-4) var(--space-5);
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.panel-card--dense .panel-card__body {
  padding: var(--space-3) var(--space-4);
  gap: var(--space-2);
}

.panel-card--scroll .panel-card__body {
  overflow-y: auto;
  max-height: 460px;
}

.panel-card__footer {
  padding: var(--space-3) var(--space-5);
  border-top: 1px solid var(--color-border);
  background: var(--color-surface-2);
}

.panel-card--dense .panel-card__footer {
  padding: var(--space-2) var(--space-4);
}

@media (max-width: 768px) {
  .panel-card__head,
  .panel-card__body,
  .panel-card__footer {
    padding-left: var(--space-4);
    padding-right: var(--space-4);
  }
}
</style>

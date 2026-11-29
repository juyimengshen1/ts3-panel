<template>
  <div class="stat-card" :class="'stat-card--' + accent">
    <div class="stat-card__head">
      <span class="stat-card__label">{{ label }}</span>
      <span v-if="icon" class="stat-card__icon">
        <AppIcon :name="icon" :size="16" />
      </span>
    </div>

    <div v-if="loading" class="stat-card__skeleton"></div>
    <div v-else class="stat-card__value">{{ value }}</div>

    <div v-if="hint" class="stat-card__hint truncate">{{ hint }}</div>

    <div v-if="$slots.footer" class="stat-card__footer">
      <slot name="footer" />
    </div>
  </div>
</template>

<script setup>
import AppIcon from './AppIcon.vue'

defineProps({
  label: { type: String, default: '' },
  value: { type: [String, Number], default: '—' },
  hint: { type: String, default: '' },
  icon: { type: String, default: '' },
  accent: { type: String, default: 'primary' }, // primary | success | warn | danger | info
  loading: { type: Boolean, default: false },
})
</script>

<style scoped>
.stat-card {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  min-width: 0;
  padding: var(--space-4) var(--space-5);
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-sm);
  transition: border-color var(--transition-fast), box-shadow var(--transition-fast);
}

.stat-card:hover {
  border-color: var(--color-border-strong);
  box-shadow: var(--shadow-md);
}

.stat-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.stat-card__label {
  font-size: 12.5px;
  font-weight: 500;
  color: var(--color-text-muted);
  letter-spacing: 0.2px;
}

.stat-card__icon {
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  border-radius: var(--radius-sm);
  background: var(--color-surface-2);
  color: var(--color-text-soft);
}

.stat-card--primary .stat-card__icon {
  background: var(--color-primary-soft);
  color: var(--color-primary);
}
.stat-card--success .stat-card__icon {
  background: var(--color-success-soft);
  color: var(--color-success);
}
.stat-card--warn .stat-card__icon {
  background: var(--color-warning-soft);
  color: var(--color-warning);
}
.stat-card--danger .stat-card__icon {
  background: var(--color-danger-soft);
  color: var(--color-danger);
}
.stat-card--info .stat-card__icon {
  background: var(--color-info-soft);
  color: var(--color-info);
}

.stat-card__value {
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
  font-size: 26px;
  font-weight: 620;
  line-height: 1.15;
  letter-spacing: -0.5px;
  color: var(--color-text);
}

.stat-card__skeleton {
  width: 72px;
  height: 30px;
  margin: 2px 0;
  border-radius: var(--radius-sm);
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

.stat-card__hint {
  font-size: 11.5px;
  color: var(--color-text-muted);
}

.stat-card__footer {
  margin-top: var(--space-2);
}
</style>

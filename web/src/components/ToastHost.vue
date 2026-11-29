<template>
  <div class="toast-host" aria-live="polite" aria-atomic="false">
    <TransitionGroup name="toast">
      <div
        v-for="t in ui.toasts"
        :key="t.id"
        class="toast"
        :class="'toast--' + t.type"
        @click="ui.dismissToast(t.id)"
      >
        <span class="toast__icon">
          <AppIcon :name="iconOf(t.type)" :size="15" />
        </span>
        <span class="toast__text">{{ t.message }}</span>
      </div>
    </TransitionGroup>
  </div>
</template>

<script setup>
import { useUiStore } from '../stores/ui.js'
import AppIcon from './AppIcon.vue'

const ui = useUiStore()

function iconOf(type) {
  if (type === 'success') return 'check'
  if (type === 'error') return 'warning'
  if (type === 'warn') return 'warning'
  return 'activity'
}
</script>

<style scoped>
.toast-host {
  position: fixed;
  top: calc(var(--topbar-h) + var(--space-3));
  right: var(--space-5);
  z-index: 200;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  pointer-events: none;
  max-width: min(380px, calc(100vw - 2 * var(--space-4)));
}

.toast {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  padding: 10px 14px;
  border-radius: var(--radius-sm);
  background: var(--color-surface);
  border: 1px solid var(--color-border-strong);
  box-shadow: var(--shadow-md);
  font-size: 13px;
  color: var(--color-text);
  pointer-events: auto;
  cursor: pointer;
}

.toast__icon {
  flex-shrink: 0;
  margin-top: 1px;
  color: var(--color-text-muted);
}

.toast__text {
  flex: 1 1 auto;
  word-break: break-word;
}

.toast--success {
  border-color: var(--color-success);
}
.toast--success .toast__icon {
  color: var(--color-success);
}
.toast--error {
  border-color: var(--color-danger);
}
.toast--error .toast__icon {
  color: var(--color-danger);
}
.toast--warn {
  border-color: var(--color-warning);
}
.toast--warn .toast__icon {
  color: var(--color-warning);
}
.toast--info {
  border-color: var(--color-info);
}
.toast--info .toast__icon {
  color: var(--color-info);
}

.toast-enter-active,
.toast-leave-active {
  transition: opacity var(--transition-base), transform var(--transition-base);
}
.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translateX(16px);
}

@media (max-width: 768px) {
  .toast-host {
    top: auto;
    bottom: var(--space-4);
    right: var(--space-4);
    left: var(--space-4);
    max-width: none;
  }
}
</style>

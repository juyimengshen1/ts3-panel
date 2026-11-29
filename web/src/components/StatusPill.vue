<template>
  <span class="status-pill" :class="'status-pill--' + tone">
    <span class="status-pill__dot"></span>
    <span class="status-pill__label">{{ label || defaultLabel }}</span>
  </span>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  status: { type: String, default: 'info' },
  label: { type: String, default: '' },
})

// 把各种状态词归一到 5 种视觉语义
const TONE_MAP = {
  running: 'success',
  online: 'success',
  success: 'success',
  ok: 'success',
  healthy: 'success',
  active: 'success',

  stopped: 'danger',
  offline: 'danger',
  fail: 'danger',
  failure: 'danger',
  error: 'danger',
  danger: 'danger',
  exited: 'danger',
  dead: 'danger',

  warn: 'warn',
  warning: 'warn',
  degraded: 'warn',
  paused: 'warn',

  info: 'info',
  idle: 'info',

  primary: 'primary',
  default: 'default',
}

const DEFAULT_LABELS = {
  running: '运行中',
  stopped: '已停止',
  online: '在线',
  offline: '离线',
  success: '成功',
  fail: '失败',
  warn: '警告',
  info: '信息',
  idle: '空闲',
}

const tone = computed(() => TONE_MAP[String(props.status).toLowerCase()] || 'default')
const defaultLabel = computed(() => DEFAULT_LABELS[String(props.status).toLowerCase()] || String(props.status))
</script>

<style scoped>
.status-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 22px;
  padding: 0 9px 0 7px;
  border-radius: var(--radius-pill);
  font-size: 11.5px;
  font-weight: 550;
  white-space: nowrap;
  background: var(--color-surface-3);
  color: var(--color-text-soft);
}

.status-pill__dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
  flex-shrink: 0;
}

.status-pill--success {
  background: var(--color-success-soft);
  color: var(--color-success);
}
.status-pill--danger {
  background: var(--color-danger-soft);
  color: var(--color-danger);
}
.status-pill--warn {
  background: var(--color-warning-soft);
  color: var(--color-warning);
}
.status-pill--info {
  background: var(--color-info-soft);
  color: var(--color-info);
}
.status-pill--primary {
  background: var(--color-primary-soft);
  color: var(--color-primary);
}
</style>

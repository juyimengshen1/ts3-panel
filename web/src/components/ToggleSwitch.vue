<template>
  <button
    type="button"
    class="toggle-switch"
    :class="{ 'toggle-switch--on': modelValue, 'toggle-switch--disabled': disabled }"
    role="switch"
    :aria-checked="modelValue ? 'true' : 'false'"
    :disabled="disabled"
    @click="toggle"
  >
    <span class="toggle-switch__track">
      <span class="toggle-switch__thumb"></span>
    </span>
  </button>
</template>

<script setup>
const props = defineProps({
  modelValue: { type: Boolean, default: false },
  disabled: { type: Boolean, default: false },
})
const emit = defineEmits(['update:modelValue'])

function toggle() {
  if (props.disabled) return
  emit('update:modelValue', !props.modelValue)
}
</script>

<style scoped>
.toggle-switch {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  padding: 0;
  border-radius: var(--radius-pill);
}

.toggle-switch__track {
  position: relative;
  width: 34px;
  height: 20px;
  border-radius: var(--radius-pill);
  background: var(--color-surface-3);
  border: 1px solid var(--color-border);
  transition: background var(--transition-fast), border-color var(--transition-fast);
}

.toggle-switch__thumb {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: var(--color-text-muted);
  transition: transform var(--transition-fast), background var(--transition-fast);
}

.toggle-switch--on .toggle-switch__track {
  background: var(--color-primary);
  border-color: var(--color-primary);
}

.toggle-switch--on .toggle-switch__thumb {
  transform: translateX(14px);
  background: var(--color-primary-text);
}

.toggle-switch--disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
</style>

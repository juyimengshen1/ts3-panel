<template>
  <div class="select-field">
    <select
      class="input select-field__native"
      :value="modelValue ?? ''"
      :disabled="disabled"
      @change="onChange"
    >
      <option v-if="placeholder" value="">{{ placeholder }}</option>
      <option v-for="opt in options" :key="String(opt.value)" :value="opt.value">
        {{ opt.label }}
      </option>
    </select>
    <span class="select-field__arrow">
      <AppIcon name="chevron-down" :size="14" />
    </span>
  </div>
</template>

<script setup>
import AppIcon from './AppIcon.vue'

const props = defineProps({
  modelValue: { type: [String, Number, Boolean, null], default: '' },
  options: { type: Array, default: () => [] },
  placeholder: { type: String, default: '' },
  disabled: { type: Boolean, default: false },
})
const emit = defineEmits(['update:modelValue'])

function onChange(e) {
  const raw = e.target.value
  // 数值型选项要还原成 number（clid / cid / maxClients 都是数字）
  const match = props.options.find((o) => String(o.value) === raw)
  emit('update:modelValue', match ? match.value : raw)
}
</script>

<style scoped>
.select-field {
  position: relative;
  min-width: 0;
}

.select-field__native {
  appearance: none;
  padding-right: 30px;
  cursor: pointer;
}

.select-field__arrow {
  position: absolute;
  top: 50%;
  right: 10px;
  transform: translateY(-50%);
  pointer-events: none;
  color: var(--color-text-muted);
  display: grid;
  place-items: center;
}
</style>

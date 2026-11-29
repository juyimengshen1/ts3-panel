<template>
  <ModalDialog
    :model-value="modelValue"
    :title="title"
    :confirm-text="confirmText"
    :danger="danger"
    :loading="loading"
    width="440px"
    @update:model-value="$emit('update:modelValue', $event)"
    @confirm="$emit('confirm')"
  >
    <p class="confirm-message">{{ message }}</p>
  </ModalDialog>
</template>

<script setup>
import ModalDialog from './ModalDialog.vue'

defineProps({
  modelValue: { type: Boolean, default: false },
  title: { type: String, default: '确认操作' },
  message: { type: String, default: '' },
  confirmText: { type: String, default: '确认' },
  danger: { type: Boolean, default: false },
  loading: { type: Boolean, default: false },
})
defineEmits(['update:modelValue', 'confirm'])
</script>

<style scoped>
.confirm-message {
  font-size: 13.5px;
  line-height: 1.7;
  color: var(--color-text-soft);
  white-space: pre-wrap;
  word-break: break-word;
}
</style>

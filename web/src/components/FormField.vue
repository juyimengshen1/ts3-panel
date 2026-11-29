<template>
  <div class="form-field" :class="{ 'form-field--error': error }">
    <label v-if="label" class="form-field__label">
      {{ label }}
      <span v-if="required" class="form-field__required">*</span>
    </label>
    <slot />
    <p v-if="error" class="form-field__error">{{ error }}</p>
    <p v-else-if="hint" class="form-field__hint">{{ hint }}</p>
  </div>
</template>

<script setup>
defineProps({
  label: { type: String, default: '' },
  hint: { type: String, default: '' },
  error: { type: String, default: '' },
  required: { type: Boolean, default: false },
})
</script>

<style scoped>
.form-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.form-field__label {
  font-size: 12px;
  font-weight: 550;
  color: var(--color-text-soft);
  letter-spacing: 0.1px;
}

.form-field__required {
  color: var(--color-danger);
  margin-left: 2px;
}

.form-field__hint {
  font-size: 11.5px;
  color: var(--color-text-muted);
  line-height: 1.5;
}

.form-field__error {
  font-size: 11.5px;
  color: var(--color-danger);
  line-height: 1.5;
}
</style>

<template>
  <div class="notfound">
    <div class="notfound__card">
      <div class="notfound__code">404</div>
      <p class="notfound__text">页面不存在或已被移除</p>
      <button class="btn btn--primary" @click="goHome">
        <AppIcon name="dashboard" :size="15" />
        <span>返回仪表盘</span>
      </button>
    </div>
  </div>
</template>

<script setup>
import { useRouter } from 'vue-router'
import AppIcon from '../components/AppIcon.vue'

const router = useRouter()

function goHome() {
  router.push({ name: 'dashboard' })
}
</script>

<style scoped>
.notfound {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 70vh;
  padding: var(--space-6);
}
.notfound__card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-3);
  width: 100%;
  max-width: 420px;
  padding: var(--space-8) var(--space-6);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface);
  box-shadow: var(--shadow-md);
  text-align: center;
}
.notfound__code {
  font-family: var(--font-mono);
  font-size: 88px;
  font-weight: 700;
  line-height: 1;
  letter-spacing: 4px;
  color: var(--color-primary);
}
.notfound__text {
  margin: 0;
  font-size: 15px;
  color: var(--color-text-soft);
}

.btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 38px;
  padding: 0 18px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-surface-2);
  color: var(--color-text);
  font-size: 14px;
  cursor: pointer;
  transition: background var(--transition-fast), border-color var(--transition-fast);
}
.btn--primary {
  background: var(--color-primary);
  border-color: var(--color-primary);
  color: var(--color-primary-text);
}
.btn--primary:hover {
  filter: brightness(1.08);
}
</style>

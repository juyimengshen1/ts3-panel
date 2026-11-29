<template>
  <header class="top-bar">
    <button class="top-bar__menu" :aria-label="'切换侧栏'" @click="$emit('toggle-sidebar')">
      <AppIcon name="menu" :size="18" />
    </button>

    <h1 class="top-bar__title truncate">{{ title }}</h1>

    <div class="top-bar__spacer"></div>

    <div class="top-bar__actions">
      <slot name="actions" />

      <button
        class="top-bar__btn"
        :title="ui.isDark ? '切换到浅色' : '切换到深色'"
        :aria-label="ui.isDark ? '切换到浅色模式' : '切换到深色模式'"
        @click="ui.toggleTheme()"
      >
        <AppIcon :name="ui.isDark ? 'sun' : 'moon'" :size="17" />
      </button>

      <div class="top-bar__user">
        <div class="top-bar__avatar">
          <AppIcon name="user" :size="15" />
        </div>
        <div class="top-bar__user-meta">
          <div class="top-bar__user-name truncate">{{ auth.username || '未登录' }}</div>
          <div class="top-bar__user-role">{{ auth.role || 'guest' }}</div>
        </div>
      </div>

      <button class="top-bar__btn" title="退出登录" aria-label="退出登录" @click="handleLogout">
        <AppIcon name="logout" :size="17" />
      </button>
    </div>
  </header>
</template>

<script setup>
import { useRouter } from 'vue-router'
import { useUiStore } from '../stores/ui.js'
import { useAuthStore } from '../stores/auth.js'
import AppIcon from './AppIcon.vue'

defineProps({
  title: { type: String, default: '' },
})
defineEmits(['toggle-sidebar'])

const ui = useUiStore()
const auth = useAuthStore()
const router = useRouter()

async function handleLogout() {
  await auth.logout()
  ui.toast('已退出登录', 'info')
  router.push({ name: 'login' })
}
</script>

<style scoped>
.top-bar {
  position: sticky;
  top: 0;
  z-index: 30;
  display: flex;
  align-items: center;
  gap: var(--space-3);
  height: var(--topbar-h);
  padding: 0 var(--space-6);
  background: color-mix(in srgb, var(--color-surface) 88%, transparent);
  backdrop-filter: blur(12px);
  border-bottom: 1px solid var(--color-border);
  flex-shrink: 0;
}

.top-bar__menu,
.top-bar__btn {
  width: 34px;
  height: 34px;
  display: grid;
  place-items: center;
  border-radius: var(--radius-sm);
  color: var(--color-text-soft);
  transition: background var(--transition-fast), color var(--transition-fast);
}

.top-bar__menu:hover,
.top-bar__btn:hover {
  background: var(--color-surface-2);
  color: var(--color-text);
}

.top-bar__title {
  font-size: 16px;
  font-weight: 640;
  letter-spacing: -0.1px;
}

.top-bar__spacer {
  flex: 1 1 auto;
}

.top-bar__actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.top-bar__user {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: 0 var(--space-2) 0 var(--space-1);
  height: 34px;
  border-left: 1px solid var(--color-border);
  margin-left: var(--space-1);
}

.top-bar__avatar {
  width: 26px;
  height: 26px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: var(--color-surface-3);
  color: var(--color-text-soft);
  flex-shrink: 0;
}

.top-bar__user-meta {
  max-width: 120px;
  line-height: 1.25;
}

.top-bar__user-name {
  font-size: 12.5px;
  font-weight: 560;
}

.top-bar__user-role {
  font-size: 10.5px;
  color: var(--color-text-muted);
  text-transform: uppercase;
  letter-spacing: 0.4px;
}

@media (max-width: 768px) {
  .top-bar {
    padding: 0 var(--space-4);
  }
  .top-bar__user-meta {
    display: none;
  }
  .top-bar__title {
    font-size: 15px;
  }
}
</style>

<template>
  <aside class="side-nav" :class="{ 'side-nav--collapsed': collapsed }">
    <div class="side-nav__brand">
      <div class="side-nav__logo">
        <AppIcon name="server" :size="18" />
      </div>
      <div v-if="!collapsed" class="side-nav__brand-text">
        <div class="side-nav__title">TS3 控制台</div>
        <div class="side-nav__subtitle">TeamSpeak 3</div>
      </div>
    </div>

    <nav class="side-nav__menu">
      <RouterLink
        v-for="item in items"
        :key="item.name"
        :to="item.to"
        class="side-nav__item"
        :class="{ 'side-nav__item--active': isActive(item) }"
        :title="collapsed ? item.label : ''"
        @click="$emit('navigate', item.name)"
      >
        <AppIcon :name="item.icon" :size="18" />
        <span v-if="!collapsed" class="side-nav__label">{{ item.label }}</span>
      </RouterLink>
    </nav>

    <div class="side-nav__footer">
      <div v-if="!collapsed" class="side-nav__hint">
        <div class="side-nav__hint-dot"></div>
        <span>TS3 ServerQuery 已连接</span>
      </div>
      <span v-else class="side-nav__hint-dot" title="TS3 ServerQuery 已连接"></span>
    </div>
  </aside>
</template>

<script setup>
import { useRoute } from 'vue-router'
import AppIcon from './AppIcon.vue'

defineProps({
  collapsed: { type: Boolean, default: false },
})
defineEmits(['navigate'])

const route = useRoute()

const items = [
  { name: 'dashboard', label: '仪表盘', icon: 'dashboard', to: '/' },
  { name: 'containers', label: '容器状态', icon: 'box', to: '/containers' },
  { name: 'server', label: '服务器配置', icon: 'sliders', to: '/server' },
  { name: 'logs', label: '操作日志', icon: 'list', to: '/logs' },
]

function isActive(item) {
  return route.name === item.name
}
</script>

<style scoped>
.side-nav {
  width: var(--sidebar-w);
  height: 100vh;
  display: flex;
  flex-direction: column;
  background: var(--color-surface);
  border-right: 1px solid var(--color-border);
  transition: width var(--transition-base);
  overflow: hidden;
}

.side-nav--collapsed {
  width: var(--sidebar-w-collapsed);
}

.side-nav__brand {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  height: var(--topbar-h);
  padding: 0 var(--space-4);
  border-bottom: 1px solid var(--color-border);
  flex-shrink: 0;
}

.side-nav__logo {
  width: 32px;
  height: 32px;
  flex-shrink: 0;
  display: grid;
  place-items: center;
  border-radius: var(--radius-sm);
  background: linear-gradient(135deg, var(--color-primary), var(--color-primary-strong));
  color: var(--color-primary-text);
}

.side-nav__brand-text {
  min-width: 0;
}

.side-nav__title {
  font-size: 14px;
  font-weight: 640;
  letter-spacing: -0.1px;
  white-space: nowrap;
}

.side-nav__subtitle {
  font-size: 11.5px;
  color: var(--color-text-muted);
  white-space: nowrap;
}

.side-nav__menu {
  flex: 1 1 auto;
  padding: var(--space-3) var(--space-2);
  display: flex;
  flex-direction: column;
  gap: 2px;
  overflow-y: auto;
}

.side-nav__item {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  height: 40px;
  padding: 0 var(--space-3);
  border-radius: var(--radius-sm);
  color: var(--color-text-soft);
  font-size: 13.5px;
  font-weight: 500;
  text-decoration: none;
  white-space: nowrap;
  transition: background var(--transition-fast), color var(--transition-fast);
}

.side-nav--collapsed .side-nav__item {
  justify-content: center;
  padding: 0;
}

.side-nav__item:hover {
  background: var(--color-surface-2);
  color: var(--color-text);
  text-decoration: none;
}

.side-nav__item--active {
  background: var(--color-primary-soft);
  color: var(--color-primary);
}

.side-nav__item--active:hover {
  background: var(--color-primary-soft);
  color: var(--color-primary);
}

.side-nav__label {
  overflow: hidden;
  text-overflow: ellipsis;
}

.side-nav__footer {
  flex-shrink: 0;
  padding: var(--space-3) var(--space-4) var(--space-4);
  border-top: 1px solid var(--color-border);
}

.side-nav__hint {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-size: 11.5px;
  color: var(--color-text-muted);
  white-space: nowrap;
}

.side-nav__hint-dot {
  width: 7px;
  height: 7px;
  flex-shrink: 0;
  border-radius: 50%;
  background: var(--color-success);
  box-shadow: 0 0 0 3px var(--color-success-soft);
}

.side-nav--collapsed .side-nav__footer {
  display: flex;
  justify-content: center;
  padding: var(--space-3) 0 var(--space-4);
}
</style>

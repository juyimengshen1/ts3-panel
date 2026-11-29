<template>
  <div class="app-shell" :class="{ 'app-shell--collapsed': collapsed }">
    <SideNav
      class="app-shell__nav"
      :class="{ 'app-shell__nav--open': drawerOpen }"
      :collapsed="collapsed"
      @navigate="onNavigate"
    />
    <div
      v-if="drawerOpen"
      class="app-shell__scrim"
      @click="drawerOpen = false"
    ></div>

    <div class="app-shell__main">
      <TopBar :title="title" @toggle-sidebar="toggleSidebar">
        <template #actions>
          <slot name="topbar-actions" />
        </template>
      </TopBar>
      <main class="app-shell__content">
        <div class="app-shell__inner">
          <RouterView v-slot="{ Component }">
            <Transition name="page" mode="out-in">
              <component :is="Component" />
            </Transition>
          </RouterView>
        </div>
      </main>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { RouterView, useRoute } from 'vue-router'
import { useUiStore } from '../stores/ui.js'
import SideNav from './SideNav.vue'
import TopBar from './TopBar.vue'

const ui = useUiStore()
const route = useRoute()

const collapsed = ref(false)
const drawerOpen = ref(false)
const isMobile = ref(false)

const TITLES = {
  dashboard: '仪表盘',
  containers: '容器状态',
  server: '服务器配置',
  logs: '操作日志',
}

const title = computed(() => TITLES[route.name] || 'TS3 控制台')

function syncViewport() {
  const w = window.innerWidth
  isMobile.value = w < 768
  if (w >= 768) drawerOpen.value = false
  // 1280 以下默认收起侧栏（仍可用按钮展开）
  collapsed.value = w < 1280 && w >= 768 ? true : collapsed.value
  if (w >= 1280 && !ui.sidebarCollapsed) collapsed.value = false
}

function toggleSidebar() {
  if (isMobile.value) {
    drawerOpen.value = !drawerOpen.value
    return
  }
  collapsed.value = !collapsed.value
  ui.setSidebarCollapsed(collapsed.value)
}

function onNavigate() {
  if (isMobile.value) drawerOpen.value = false
}

watch(
  () => route.fullPath,
  () => {
    drawerOpen.value = false
  },
)

onMounted(() => {
  collapsed.value = ui.sidebarCollapsed
  syncViewport()
  window.addEventListener('resize', syncViewport)
})
onUnmounted(() => {
  window.removeEventListener('resize', syncViewport)
})
</script>

<style scoped>
.app-shell {
  display: flex;
  min-height: 100vh;
  background: var(--color-bg);
}

.app-shell__nav {
  position: fixed;
  inset: 0 auto 0 0;
  z-index: 40;
}

.app-shell__main {
  flex: 1 1 auto;
  min-width: 0;
  margin-left: var(--sidebar-w);
  display: flex;
  flex-direction: column;
  transition: margin-left var(--transition-base);
}

.app-shell--collapsed .app-shell__main {
  margin-left: var(--sidebar-w-collapsed);
}

.app-shell__content {
  flex: 1 1 auto;
  padding: var(--space-6);
}

.app-shell__inner {
  width: 100%;
  max-width: var(--content-max);
  margin: 0 auto;
}

.app-shell__scrim {
  position: fixed;
  inset: 0;
  z-index: 39;
  background: var(--overlay);
  backdrop-filter: blur(2px);
}

@media (max-width: 768px) {
  .app-shell__main,
  .app-shell--collapsed .app-shell__main {
    margin-left: 0;
  }
  .app-shell__nav {
    transform: translateX(-100%);
    transition: transform var(--transition-base);
  }
  .app-shell__nav--open {
    transform: translateX(0);
  }
  .app-shell__content {
    padding: var(--space-4);
  }
}

/* 路由切换的轻微淡入，避免深色下白闪 */
.page-enter-active,
.page-leave-active {
  transition: opacity var(--transition-fast);
}
.page-enter-from,
.page-leave-to {
  opacity: 0;
}
</style>

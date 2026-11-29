import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '../stores/auth.js'

import AppShell from '../components/AppShell.vue'
import LoginView from '../views/LoginView.vue'
import DashboardView from '../views/DashboardView.vue'
import ContainersView from '../views/ContainersView.vue'
import ServerView from '../views/ServerView.vue'
import LogsView from '../views/LogsView.vue'
import NotFoundView from '../views/NotFoundView.vue'

const routes = [
  {
    path: '/login',
    name: 'login',
    component: LoginView,
    meta: { public: true, title: '登录' },
  },
  {
    path: '/',
    component: AppShell,
    children: [
      {
        path: '',
        name: 'dashboard',
        component: DashboardView,
        meta: { title: '仪表盘' },
      },
      {
        path: 'containers',
        name: 'containers',
        component: ContainersView,
        meta: { title: '容器状态' },
      },
      {
        path: 'server',
        name: 'server',
        component: ServerView,
        meta: { title: '服务器配置' },
      },
      {
        path: 'logs',
        name: 'logs',
        component: LogsView,
        meta: { title: '操作日志' },
      },
    ],
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: NotFoundView,
    meta: { public: true, title: '页面不存在' },
  },
]

const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior: () => ({ top: 0 }),
})

router.beforeEach(async (to) => {
  const auth = useAuthStore()

  // 首次进入时用 /auth/me 恢复会话（httpOnly Cookie 无法在前端读，只能问后端）
  if (!auth.ready) {
    await auth.fetchMe()
  }

  if (!to.meta.public && !auth.isAuthenticated) {
    return { name: 'login', query: to.fullPath !== '/' ? { redirect: to.fullPath } : {} }
  }

  if (to.name === 'login' && auth.isAuthenticated) {
    return { name: 'dashboard' }
  }

  return true
})

router.afterEach((to) => {
  const base = 'TS3 控制台'
  document.title = to.meta.title ? `${to.meta.title} · ${base}` : base
})

export default router

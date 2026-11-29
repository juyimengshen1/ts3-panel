import { defineStore } from 'pinia'

const THEME_KEY = 'ts3p.theme'
const SIDEBAR_KEY = 'ts3p.sidebarCollapsed'
const TOAST_TTL = 4000

function readTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY)
    if (saved === 'dark' || saved === 'light') return saved
  } catch {
    /* ignore */
  }
  // 默认深色（契约 §5：深色为默认）
  return 'dark'
}

function applyTheme(theme) {
  if (typeof document === 'undefined') return
  document.documentElement.setAttribute('data-theme', theme)
  document.documentElement.style.colorScheme = theme
}

let seq = 0

export const useUiStore = defineStore('ui', {
  state: () => ({
    theme: readTheme(),
    sidebarCollapsed: (() => {
      try {
        return localStorage.getItem(SIDEBAR_KEY) === '1'
      } catch {
        return false
      }
    })(),
    toasts: [],
  }),

  getters: {
    isDark: (s) => s.theme === 'dark',
    toastCount: (s) => s.toasts.length,
  },

  actions: {
    initTheme() {
      applyTheme(this.theme)
    },

    setTheme(theme) {
      const next = theme === 'light' ? 'light' : 'dark'
      this.theme = next
      applyTheme(next)
      try {
        localStorage.setItem(THEME_KEY, next)
      } catch {
        /* ignore */
      }
    },

    toggleTheme() {
      this.setTheme(this.theme === 'dark' ? 'light' : 'dark')
    },

    setSidebarCollapsed(v) {
      this.sidebarCollapsed = Boolean(v)
      try {
        localStorage.setItem(SIDEBAR_KEY, this.sidebarCollapsed ? '1' : '0')
      } catch {
        /* ignore */
      }
    },

    /**
     * 轻提示
     * @param {string} message 纯文本（渲染走插值，不拼 HTML）
     * @param {'info'|'success'|'warn'|'error'} type
     */
    toast(message, type = 'info') {
      const id = ++seq
      const text = String(message == null ? '' : message).slice(0, 500)
      this.toasts.push({ id, message: text, type })
      if (this.toasts.length > 5) this.toasts.shift()
      setTimeout(() => this.dismissToast(id), TOAST_TTL)
      return id
    },

    dismissToast(id) {
      const i = this.toasts.findIndex((t) => t.id === id)
      if (i >= 0) this.toasts.splice(i, 1)
    },

    clearToasts() {
      this.toasts = []
    },
  },
})

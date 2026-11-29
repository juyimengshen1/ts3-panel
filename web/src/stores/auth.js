import { defineStore } from 'pinia'
import { api, setCsrfToken } from '../api/index.js'

export const useAuthStore = defineStore('auth', {
  state: () => ({
    user: null,
    csrfToken: '',
    expiresAt: 0,
    loading: false,
    error: '',
    ready: false,
  }),

  getters: {
    isAuthenticated: (s) => Boolean(s.user),
    username: (s) => (s.user ? s.user.username : ''),
    role: (s) => (s.user ? s.user.role : ''),
    expiresInSeconds: (s) => (s.expiresAt ? Math.max(0, Math.floor((s.expiresAt - Date.now()) / 1000)) : 0),
  },

  actions: {
    applySession({ user, csrfToken, expiresIn, expiresAt }) {
      this.user = user || null
      this.csrfToken = csrfToken || ''
      setCsrfToken(this.csrfToken)
      if (expiresAt) this.expiresAt = Number(expiresAt)
      else if (expiresIn) this.expiresAt = Date.now() + Number(expiresIn) * 1000
    },

    async login(username, password) {
      this.loading = true
      this.error = ''
      try {
        const res = await api.auth.login(String(username || '').trim(), String(password || ''))
        this.applySession(res)
        this.ready = true
        return res
      } catch (err) {
        this.error = err.message || '登录失败'
        throw err
      } finally {
        this.loading = false
      }
    },

    /** 页面刷新后恢复登录态 */
    async fetchMe() {
      try {
        const res = await api.auth.me()
        this.applySession({
          user: res.user,
          csrfToken: res.csrfToken,
          expiresAt: res.expiresAt,
        })
        this.ready = true
        return true
      } catch {
        this.clear()
        this.ready = true
        return false
      }
    },

    async logout() {
      try {
        await api.auth.logout()
      } catch {
        /* 即使失败也清本地态 */
      }
      this.clear()
    },

    clear() {
      this.user = null
      this.csrfToken = ''
      this.expiresAt = 0
      this.error = ''
      setCsrfToken('')
    },
  },
})

import { defineStore } from 'pinia'
import { api } from '../api/index.js'

const MAX_POINTS = 360

export const useOverviewStore = defineStore('overview', {
  state: () => ({
    data: null,
    history: [],
    loading: false,
    error: '',
    lastUpdated: 0,
    timer: null,
    inflight: false,
  }),

  getters: {
    server: (s) => (s.data ? s.data.server : null),
    clients: (s) => (s.data ? s.data.clients || [] : []),
    channels: (s) => (s.data ? s.data.channels || [] : []),
    container: (s) => (s.data ? s.data.container : null),
    host: (s) => (s.data ? s.data.host : null),
    warnings: (s) => (s.data ? s.data.warnings || [] : []),
    onlineCount: (s) => (s.data && s.data.server ? s.data.server.onlineClients : 0),
  },

  actions: {
    applyHistory(points) {
      if (!Array.isArray(points)) return
      this.history = points.slice(-MAX_POINTS)
    },

    async refresh() {
      if (this.inflight) return this.data
      this.inflight = true
      this.loading = true
      this.error = ''
      try {
        const res = await api.overview.get()
        this.data = res
        if (res && Array.isArray(res.history)) this.applyHistory(res.history)
        this.lastUpdated = Date.now()
        return res
      } catch (err) {
        this.error = err.message || '概览数据加载失败'
        throw err
      } finally {
        this.loading = false
        this.inflight = false
      }
    },

    startPolling(intervalMs = 10000) {
      this.stopPolling()
      this.refresh().catch(() => {})
      this.timer = setInterval(() => {
        if (typeof document !== 'undefined' && document.hidden) return
        this.refresh().catch(() => {})
      }, intervalMs)
    },

    stopPolling() {
      if (this.timer) {
        clearInterval(this.timer)
        this.timer = null
      }
    },
  },
})

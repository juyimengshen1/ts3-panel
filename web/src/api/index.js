import axios from 'axios'

const CSRF_COOKIE = 'ts3p_csrf'

function readCookie(name) {
  if (typeof document === 'undefined') return ''
  const parts = document.cookie ? document.cookie.split(';') : []
  for (const part of parts) {
    const idx = part.indexOf('=')
    const k = (idx >= 0 ? part.slice(0, idx) : part).trim()
    if (k === name) return decodeURIComponent((idx >= 0 ? part.slice(idx + 1) : '').trim())
  }
  return ''
}

const client = axios.create({
  baseURL: '/api',
  timeout: 20000,
  withCredentials: true,
  headers: { 'X-Requested-With': 'XMLHttpRequest' },
})

let csrfToken = ''

export function setCsrfToken(token) {
  csrfToken = String(token || '')
}

export function getCsrfToken() {
  return csrfToken || readCookie(CSRF_COOKIE)
}

// 写请求自动带上双提交令牌
client.interceptors.request.use((config) => {
  const method = (config.method || 'get').toLowerCase()
  if (!['get', 'head', 'options'].includes(method)) {
    const token = getCsrfToken()
    if (token) config.headers['X-CSRF-Token'] = token
  }
  return config
})

/** 统一错误：把后端的 {error:{code,message}} 摊平成 Error */
function normalizeError(err) {
  const res = err && err.response
  const payload = res && res.data
  const apiErr = payload && payload.error
  const message =
    (apiErr && apiErr.message) ||
    (typeof payload === 'string' && payload) ||
    err.message ||
    '请求失败'
  const out = new Error(message)
  out.status = res ? res.status : 0
  out.code = (apiErr && apiErr.code) || 'NETWORK_ERROR'
  out.details = (apiErr && apiErr.details) || null
  throw out
}

client.interceptors.response.use(
  (res) => res.data,
  (err) => normalizeError(err),
)

/** 401 时通知外层（router 守卫 / store 自行清理） */
export function onUnauthorized(handler) {
  client.interceptors.response.use(null, (err) => {
    if (err && err.status === 401) handler()
    return Promise.reject(err)
  })
}

export const api = {
  auth: {
    login: (username, password) => client.post('/auth/login', { username, password }),
    logout: () => client.post('/auth/logout'),
    me: () => client.get('/auth/me'),
  },

  overview: {
    get: () => client.get('/overview'),
    recentAudit: (limit = 10) => client.get('/overview/recent-audit', { params: { limit } }),
  },

  server: {
    info: () => client.get('/server/info'),
    settings: () => client.get('/server/settings'),
    updateSettings: (patch) => client.put('/server/settings', patch),
    broadcast: (payload) => client.post('/server/broadcast', payload),
    clients: () => client.get('/server/clients'),
    kick: (clid, payload = {}) => client.post(`/server/clients/${clid}/kick`, payload),
    ban: (clid, payload = {}) => client.post(`/server/clients/${clid}/ban`, payload),
    move: (clid, payload) => client.post(`/server/clients/${clid}/move`, payload),
    channels: () => client.get('/server/channels'),
    createChannel: (payload) => client.post('/server/channels', payload),
    deleteChannel: (cid, force = true) => client.delete(`/server/channels/${cid}`, { params: { force } }),
    updateChannel: (cid, patch) => client.put(`/server/channels/${cid}`, patch),
  },

  containers: {
    list: () => client.get('/containers'),
    action: (name, action) => client.post(`/containers/${encodeURIComponent(name)}/${action}`),
  },

  logs: {
    list: (params) => client.get('/logs', { params }),
    actions: () => client.get('/logs/actions'),
    /** 返回可直接放进 <a download> 的 URL（令牌走 Cookie，不需要拼 token） */
    exportUrl: (params = {}) => {
      const qs = new URLSearchParams()
      for (const [k, v] of Object.entries(params)) {
        if (v !== undefined && v !== null && v !== '') qs.set(k, String(v))
      }
      const q = qs.toString()
      return `/api/logs/export${q ? '?' + q : ''}`
    },
  },

  health: () => client.get('/health'),
}

export default api
export { client }

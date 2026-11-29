import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { config } from './config.js'
import { logger } from './logger.js'

const FILE = 'audit.jsonl'

function filePath() {
  return path.join(config.audit.dir, FILE)
}

function rotatedPath(i) {
  return path.join(config.audit.dir, `audit.${i}.jsonl`)
}

let writeChain = Promise.resolve()
let inMemory = []
let loaded = false

function ensureDirSync() {
  try {
    fs.mkdirSync(config.audit.dir, { recursive: true })
  } catch {
    /* ignore */
  }
}

function rotateIfNeeded() {
  try {
    const st = fs.statSync(filePath())
    if (st.size < config.audit.maxBytes) return
    for (let i = config.audit.keep - 1; i >= 1; i -= 1) {
      const from = i === 1 ? filePath() : rotatedPath(i - 1)
      const to = rotatedPath(i)
      if (fs.existsSync(from)) {
        if (i === config.audit.keep - 1 && fs.existsSync(to)) fs.unlinkSync(to)
        fs.renameSync(from, to)
      }
    }
  } catch {
    /* 文件不存在等，忽略 */
  }
}

function appendSync(entry) {
  ensureDirSync()
  rotateIfNeeded()
  fs.appendFileSync(filePath(), JSON.stringify(entry) + '\n', { mode: 0o640 })
}

async function readAll() {
  ensureDirSync()
  const files = []
  for (let i = config.audit.keep - 1; i >= 1; i -= 1) {
    const p = rotatedPath(i)
    if (fs.existsSync(p)) files.push(p)
  }
  if (fs.existsSync(filePath())) files.push(filePath())

  const out = []
  for (const f of files) {
    const raw = await fsp.readFile(f, 'utf8').catch(() => '')
    for (const line of raw.split('\n')) {
      if (!line.trim()) continue
      try {
        out.push(JSON.parse(line))
      } catch {
        /* 跳过损坏行 */
      }
    }
  }
  return out
}

const SENSITIVE = /^(password|passwd|secret|token|authorization|cookie|newPassword|oldPassword)$/i

/** 递归清洗敏感字段 */
export function scrub(value, depth = 0) {
  if (depth > 5) return '…'
  if (value === null || value === undefined) return value
  if (Array.isArray(value)) return value.slice(0, 30).map((v) => scrub(v, depth + 1))
  if (typeof value === 'object') {
    const out = {}
    for (const [k, v] of Object.entries(value)) {
      out[k] = SENSITIVE.test(k) ? '***' : scrub(v, depth + 1)
    }
    return out
  }
  if (typeof value === 'string' && value.length > 500) return value.slice(0, 500) + '…'
  return value
}

/** detail 统一序列化成可读单行字符串（前端直接显示） */
function toDetailString(detail) {
  if (detail === null || detail === undefined) return ''
  if (typeof detail === 'string') return detail
  const clean = scrub(detail)
  try {
    const json = JSON.stringify(clean)
    if (json === '{}') return ''
    return json
  } catch {
    return String(clean)
  }
}

/**
 * 追加一条审计记录
 * @param {object} entry { action, username, target, result('success'|'fail'), level, detail, ip, userAgent }
 */
export function writeAudit(entry) {
  const ok = entry.result !== 'fail'
  const record = {
    id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
    ts: new Date().toISOString(),
    username: entry.username || entry.actor || 'anonymous',
    action: entry.action || 'unknown',
    target: entry.target || '',
    result: ok ? 'success' : 'fail',
    level: entry.level || (ok ? 'info' : 'warn'),
    detail: toDetailString(entry.detail),
    ip: entry.ip || '',
    userAgent: (entry.userAgent || '').slice(0, 250),
  }
  inMemory.push(record)
  if (inMemory.length > 500) inMemory.shift()

  writeChain = writeChain.then(
    () =>
      new Promise((resolve) => {
        try {
          appendSync(record)
        } catch (err) {
          logger.error('audit write failed', { message: err.message })
        }
        resolve()
      }),
  )
  return record
}

const ACTION_LABELS = {
  'auth.login': '登录',
  'auth.login_failed': '登录失败',
  'auth.logout': '注销',
  'auth.me_failed': '身份校验失败',
  'server.settings.update': '修改服务器设置',
  'server.broadcast': '发送广播',
  'client.kick': '踢出用户',
  'client.ban': '封禁用户',
  'client.move': '移动用户',
  'channel.create': '创建频道',
  'channel.delete': '删除频道',
  'channel.update': '修改频道',
  'container.start': '启动容器',
  'container.stop': '停止容器',
  'container.restart': '重启容器',
  'logs.export': '导出日志',
}

export function actionLabel(action) {
  return ACTION_LABELS[action] || action
}

export function actionCatalog() {
  return Object.entries(ACTION_LABELS).map(([value, label]) => ({ value, label }))
}

export async function queryLogs({
  page = 1,
  pageSize = 20,
  q = '',
  action = '',
  level = '',
  from = '',
  to = '',
  result = '',
} = {}) {
  const perPage = Math.min(Math.max(Number(pageSize) || 20, 1), 500)
  let rows = await readAll()

  if (action) rows = rows.filter((r) => r.action === action)
  if (level) rows = rows.filter((r) => (r.level || 'info') === level)
  if (result) {
    const want = result === 'failure' ? 'fail' : result
    rows = rows.filter((r) => r.result === want)
  }

  if (from) {
    const t = Number(from) || Date.parse(from)
    if (Number.isFinite(t)) rows = rows.filter((r) => Date.parse(r.ts) >= t)
  }
  if (to) {
    const t = Number(to) || Date.parse(to)
    if (Number.isFinite(t)) rows = rows.filter((r) => Date.parse(r.ts) <= t)
  }

  if (q) {
    const needle = String(q).toLowerCase().slice(0, 100)
    rows = rows.filter((r) => {
      const hay = `${r.action} ${r.username} ${r.target} ${r.ip} ${r.detail}`.toLowerCase()
      return hay.includes(needle)
    })
  }

  rows.sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts))
  const total = rows.length
  const current = Math.max(1, Number(page) || 1)
  const start = (current - 1) * perPage
  return {
    items: rows.slice(start, start + perPage),
    total,
    page: current,
    pageSize: perPage,
    pages: Math.max(1, Math.ceil(total / perPage)),
  }
}

export async function exportLogs({ format = 'json', ...filters } = {}) {
  const { items } = await queryLogs({ ...filters, page: 1, pageSize: 200000 })
  if (format === 'csv') {
    const header = ['ts', 'username', 'action', 'target', 'result', 'level', 'ip', 'detail']
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
    const lines = [header.join(',')]
    for (const r of items) lines.push(header.map((h) => esc(r[h])).join(','))
    return { contentType: 'text/csv; charset=utf-8', body: '\uFEFF' + lines.join('\n') }
  }
  return { contentType: 'application/json; charset=utf-8', body: JSON.stringify(items, null, 2) }
}

export async function recentAudit(limit = 50) {
  if (!loaded) {
    loaded = true
    try {
      inMemory = (await readAll()).slice(-500)
    } catch {
      /* ignore */
    }
  }
  return inMemory.slice(-limit).reverse()
}

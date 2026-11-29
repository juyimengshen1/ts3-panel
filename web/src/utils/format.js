/** 格式化工具（契约 §4.5 固定导出） */

/** 字节数 → 人类可读：1536 → "1.5 KB" */
export function formatBytes(n, digits = 1) {
  const v = Number(n)
  if (!Number.isFinite(v) || v <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB']
  let i = 0
  let x = v
  while (x >= 1024 && i < units.length - 1) {
    x /= 1024
    i += 1
  }
  const d = i === 0 ? 0 : digits
  return `${x.toFixed(d)} ${units[i]}`
}

/** 秒 → "2天 3小时" */
export function formatDuration(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0))
  if (s < 60) return `${s} 秒`
  const d = Math.floor(s / 86400)
  const h = Math.floor((s % 86400) / 3600)
  const m = Math.floor((s % 3600) / 60)
  if (d > 0) return h > 0 ? `${d} 天 ${h} 小时` : `${d} 天`
  if (h > 0) return m > 0 ? `${h} 小时 ${m} 分` : `${h} 小时`
  return `${m} 分`
}

/** 数字加千分位 */
export function formatNumber(n) {
  const v = Number(n)
  if (!Number.isFinite(v)) return '—'
  return v.toLocaleString('zh-CN')
}

function pad(n) {
  return String(n).padStart(2, '0')
}

function toDate(ts) {
  if (ts instanceof Date) return ts
  if (typeof ts === 'number') return new Date(ts)
  if (typeof ts === 'string') {
    const d = new Date(ts)
    if (!Number.isNaN(d.getTime())) return d
  }
  return null
}

/** 时间戳/ISO → "2026-11-29 14:05:00" */
export function formatDateTime(ts) {
  const d = toDate(ts)
  if (!d) return '—'
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(
    d.getMinutes(),
  )}:${pad(d.getSeconds())}`
}

/** 时间戳/ISO → "14:05" */
export function formatTime(ts) {
  const d = toDate(ts)
  if (!d) return '—'
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** 时间戳/ISO → "3 分钟前" */
export function relativeTime(ts) {
  const d = toDate(ts)
  if (!d) return '—'
  const diff = Math.floor((Date.now() - d.getTime()) / 1000)
  if (diff < 0) return '刚刚'
  if (diff < 10) return '刚刚'
  if (diff < 60) return `${diff} 秒前`
  if (diff < 3600) return `${Math.floor(diff / 60)} 分钟前`
  if (diff < 86400) return `${Math.floor(diff / 3600)} 小时前`
  if (diff < 86400 * 30) return `${Math.floor(diff / 86400)} 天前`
  return formatDateTime(d)
}

/** 百分比：12.345 → "12.3%" */
export function formatPercent(n, digits = 1) {
  const v = Number(n)
  if (!Number.isFinite(v)) return '—'
  return `${v.toFixed(digits)}%`
}

/** 夹逼 */
export function clamp(n, min, max) {
  const v = Number(n)
  if (!Number.isFinite(v)) return min
  return Math.min(max, Math.max(min, v))
}

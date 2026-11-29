import { ApiError } from './http.js'

export function assertString(value, field, { min = 0, max = 1024, trim = true } = {}) {
  if (typeof value !== 'string') {
    throw new ApiError(400, 'VALIDATION_FAILED', `字段 ${field} 必须是字符串`, { field })
  }
  const v = trim ? value.trim() : value
  if (v.length < min) {
    throw new ApiError(400, 'VALIDATION_FAILED', `字段 ${field} 至少 ${min} 个字符`, { field })
  }
  if (v.length > max) {
    throw new ApiError(400, 'VALIDATION_FAILED', `字段 ${field} 最多 ${max} 个字符`, { field })
  }
  return trim ? v : value
}

export function assertInt(value, field, { min = -Infinity, max = Infinity } = {}) {
  const n = typeof value === 'number' ? value : Number.parseInt(String(value), 10)
  if (!Number.isInteger(n)) {
    throw new ApiError(400, 'VALIDATION_FAILED', `字段 ${field} 必须是整数`, { field })
  }
  if (n < min || n > max) {
    throw new ApiError(400, 'VALIDATION_FAILED', `字段 ${field} 需在 ${min}–${max} 之间`, { field })
  }
  return n
}

export function assertOneOf(value, field, allowed) {
  if (!allowed.includes(value)) {
    throw new ApiError(400, 'VALIDATION_FAILED', `字段 ${field} 只允许 ${allowed.join('/')}`, { field })
  }
  return value
}

import { config } from './config.js'
import { errors } from './http.js'
import { extractToken, tokenToAuth, hitGlobalRate } from './auth.js'

/** 把请求 IP 挂到 req.clientIp（统一口径：X-Forwarded-For 首个，否则 socket） */
function resolveIp(req) {
  const fwd = req.get('x-forwarded-for')
  if (fwd) return fwd.split(',')[0].trim()
  return req.ip || req.socket?.remoteAddress || ''
}

/** 解析认证态，挂到 req.auth */
export function attachAuth(req, res, next) {
  req.clientIp = resolveIp(req)
  const token = extractToken(req)
  req.auth = token ? tokenToAuth(token) : null
  next()
}

export function requireAuth(req, res, next) {
  if (!req.auth) return next(errors.unauthorized())
  next()
}

/** CSRF 双提交校验：Cookie ts3p_csrf 必须与头 X-CSRF-Token 一致 */
export function requireCsrf(req, res, next) {
  const safe = req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS'
  if (safe) return next()

  const cookieToken = req.cookies ? req.cookies[config.cookie.csrfName] : ''
  const headerToken = req.get('x-csrf-token') || ''
  if (!cookieToken || !headerToken) return next(errors.csrfFailed('缺少 CSRF 令牌'))
  if (cookieToken !== headerToken) return next(errors.csrfFailed())
  next()
}

/** 全局请求限流（每 IP 每分钟） */
export function globalRateLimit(req, res, next) {
  if (req.path === '/api/health') return next()
  const out = hitGlobalRate(req.clientIp || resolveIp(req))
  if (!out.allowed) {
    res.set('Retry-After', String(out.retryAfterSeconds || 60))
    return next(errors.rateLimited())
  }
  next()
}

/**
 * 同站校验（补充 CSRF 的双保险）：
 * 有 Origin/Referer 时必须与请求 Host 一致；都没有（curl 等非浏览器）时放行，
 * 因为此时没有 Cookie 自动携带的浏览器语义，CSRF 前提不成立。
 */
export function sameSiteGuard(req, res, next) {
  const safe = req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS'
  if (safe) return next()

  const origin = req.get('origin')
  const referer = req.get('referer')
  const host = req.get('host')

  const source = origin || referer
  if (!source) return next()

  try {
    const srcHost = new URL(source).host
    if (srcHost !== host) return next(errors.csrfFailed('跨站请求被拒绝'))
  } catch {
    return next(errors.csrfFailed('请求来源不合法'))
  }
  next()
}

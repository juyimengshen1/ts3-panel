import crypto from 'node:crypto'
import jwt from 'jsonwebtoken'
import { config } from './config.js'

export const CSRF_SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

/** 定时安全字符串比较 */
export function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false
  const ba = Buffer.from(a)
  const bb = Buffer.from(b)
  if (ba.length !== bb.length) return false
  return crypto.timingSafeEqual(ba, bb)
}

export function newCsrfToken() {
  return crypto.randomBytes(32).toString('hex')
}

export function signToken(username, role = 'admin') {
  return jwt.sign({ sub: username, role }, config.jwt.secret, {
    algorithm: 'HS256',
    expiresIn: Math.floor(config.jwt.expiresInMs / 1000),
    issuer: config.jwt.issuer,
  })
}

export function verifyToken(token) {
  try {
    const payload = jwt.verify(token, config.jwt.secret, {
      algorithms: ['HS256'],
      issuer: config.jwt.issuer,
    })
    return { sub: payload.sub, role: payload.role, exp: payload.exp }
  } catch {
    return null
  }
}

/** 从 Cookie 或 Authorization 头取 token（Cookie 优先） */
export function extractToken(req) {
  const cookieToken = req.cookies ? req.cookies[config.cookie.name] : null
  if (cookieToken) return cookieToken
  const header = req.headers.authorization || ''
  const m = /^Bearer\s+(.+)$/i.exec(header.trim())
  return m ? m[1] : null
}

export function tokenToAuth(token) {
  if (!token) return null
  const payload = verifyToken(token)
  if (!payload) return null
  return {
    username: payload.sub,
    role: payload.role,
    expiresAt: payload.exp * 1000,
  }
}

// ---------------- 登录失败计数（IP + 用户名） ----------------

const attempts = new Map() // key -> { count, firstAt, blockedUntil }

function keyOf(ip, username) {
  return `${ip || '-'}::${username || '-'}`
}

/** 返回 { blocked, retryAfterSeconds, remaining } */
export function checkLoginRate(ip, username) {
  const now = Date.now()
  const rec = attempts.get(keyOf(ip, username))
  if (!rec) return { blocked: false, remaining: config.rateLimit.loginMax }
  if (rec.blockedUntil && rec.blockedUntil > now) {
    return {
      blocked: true,
      retryAfterSeconds: Math.ceil((rec.blockedUntil - now) / 1000),
      remaining: 0,
    }
  }
  if (now - rec.firstAt > config.rateLimit.loginWindowMs) {
    attempts.delete(keyOf(ip, username))
    return { blocked: false, remaining: config.rateLimit.loginMax }
  }
  return { blocked: false, remaining: Math.max(0, config.rateLimit.loginMax - rec.count) }
}

export function recordLoginFailure(ip, username) {
  const now = Date.now()
  const k = keyOf(ip, username)
  const rec = attempts.get(k)
  if (!rec || now - rec.firstAt > config.rateLimit.loginWindowMs) {
    attempts.set(k, { count: 1, firstAt: now, blockedUntil: 0 })
    return
  }
  rec.count += 1
  if (rec.count >= config.rateLimit.loginMax) {
    rec.blockedUntil = now + config.rateLimit.loginWindowMs
  }
}

export function clearLoginFailures(ip, username) {
  attempts.delete(keyOf(ip, username))
}

export function resetAllRateLimits() {
  attempts.clear()
}

// ---------------- 全局请求限流 ----------------

const globalHits = new Map() // ip -> { count, resetAt }

export function hitGlobalRate(ip) {
  const now = Date.now()
  const rec = globalHits.get(ip)
  if (!rec || now > rec.resetAt) {
    globalHits.set(ip, { count: 1, resetAt: now + config.rateLimit.globalWindowMs })
    return { allowed: true }
  }
  rec.count += 1
  if (rec.count > config.rateLimit.globalMax) {
    return { allowed: false, retryAfterSeconds: Math.ceil((rec.resetAt - now) / 1000) }
  }
  return { allowed: true }
}

// 定期清理过期计数，避免内存增长
const sweeper = setInterval(() => {
  const now = Date.now()
  for (const [k, v] of globalHits) if (now > v.resetAt) globalHits.delete(k)
  for (const [k, v] of attempts) {
    const expired = v.blockedUntil ? v.blockedUntil < now : now - v.firstAt > config.rateLimit.loginWindowMs
    if (expired) attempts.delete(k)
  }
}, 60_000)
if (sweeper.unref) sweeper.unref()

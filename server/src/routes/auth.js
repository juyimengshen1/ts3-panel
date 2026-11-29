import { Router } from 'express'
import { config } from '../config.js'
import { errors, asyncHandler } from '../http.js'
import {
  signToken,
  newCsrfToken,
  checkLoginRate,
  recordLoginFailure,
  clearLoginFailures,
  extractToken,
  tokenToAuth,
} from '../auth.js'
import { verifyPassword } from '../scripts/hash-password.js'
import { writeAudit } from '../audit.js'

const router = Router()

function clientIp(req) {
  const fwd = req.get('x-forwarded-for')
  if (fwd) return fwd.split(',')[0].trim()
  return req.ip || req.socket?.remoteAddress || ''
}

function checkCredentials(username, password) {
  if (!config.admin.passwordHash) return false
  if (username !== config.admin.username) return false
  return verifyPassword(password, config.admin.passwordHash)
}

function cookieOptions(maxAgeMs) {
  return {
    httpOnly: true,
    sameSite: 'strict',
    secure: config.cookie.secure,
    path: '/',
    maxAge: maxAgeMs,
  }
}

function csrfCookieOptions(maxAgeMs) {
  return {
    httpOnly: false, // 前端要读出来放请求头（双提交模式）
    sameSite: 'strict',
    secure: config.cookie.secure,
    path: '/',
    maxAge: maxAgeMs,
  }
}

router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const { username, password } = req.body || {}
    const ip = clientIp(req)
    const ua = req.get('user-agent')

    if (typeof username !== 'string' || typeof password !== 'string' || !username || !password) {
      throw errors.validation('用户名和密码不能为空')
    }
    if (username.length > 64 || password.length > 128) {
      throw errors.validation('用户名或密码过长')
    }

    const rate = checkLoginRate(ip, username)
    if (rate.blocked) {
      writeAudit({
        action: 'auth.login_failed',
        username,
        target: 'panel',
        result: 'fail',
        level: 'warn',
        detail: { reason: 'rate_limited', retryAfterSeconds: rate.retryAfterSeconds },
        ip,
        userAgent: ua,
      })
      res.set('Retry-After', String(rate.retryAfterSeconds))
      throw errors.tooManyAttempts(`登录尝试次数过多，请 ${rate.retryAfterSeconds} 秒后再试`)
    }

    if (!checkCredentials(username, password)) {
      recordLoginFailure(ip, username)
      writeAudit({
        action: 'auth.login_failed',
        username,
        target: 'panel',
        result: 'fail',
        level: 'warn',
        detail: { reason: 'bad_credentials', remaining: Math.max(0, rate.remaining - 1) },
        ip,
        userAgent: ua,
      })
      throw errors.invalidCredentials()
    }

    clearLoginFailures(ip, username)

    const token = signToken(username, 'admin')
    const csrf = newCsrfToken()

    res.cookie(config.cookie.name, token, cookieOptions(config.jwt.expiresInMs))
    res.cookie(config.cookie.csrfName, csrf, csrfCookieOptions(config.jwt.expiresInMs))

    writeAudit({
      action: 'auth.login',
      username,
      target: 'panel',
      result: 'success',
      detail: { role: 'admin' },
      ip,
      userAgent: ua,
    })

    res.json({
      token,
      csrfToken: csrf,
      expiresIn: Math.floor(config.jwt.expiresInMs / 1000),
      user: { username, role: 'admin' },
    })
  }),
)

router.post(
  '/logout',
  asyncHandler(async (req, res) => {
    const auth = tokenToAuth(extractToken(req))
    res.clearCookie(config.cookie.name, { path: '/' })
    res.clearCookie(config.cookie.csrfName, { path: '/' })
    if (auth) {
      writeAudit({
        action: 'auth.logout',
        username: auth.username,
        target: 'panel',
        result: 'success',
        ip: clientIp(req),
        userAgent: req.get('user-agent'),
      })
    }
    res.json({ ok: true })
  }),
)

router.get(
  '/me',
  asyncHandler(async (req, res) => {
    const auth = tokenToAuth(extractToken(req))
    if (!auth) {
      writeAudit({
        action: 'auth.me_failed',
        username: 'anonymous',
        target: 'panel',
        result: 'fail',
        level: 'warn',
        ip: clientIp(req),
        userAgent: req.get('user-agent'),
      })
      throw errors.unauthorized()
    }
    // 每次 me 都刷新 CSRF token，保证前端总能拿到可用的双提交凭证
    const csrf = newCsrfToken()
    res.cookie(config.cookie.csrfName, csrf, csrfCookieOptions(config.jwt.expiresInMs))
    res.json({
      user: { username: auth.username, role: auth.role },
      csrfToken: csrf,
      expiresAt: auth.expiresAt,
    })
  }),
)

export default router

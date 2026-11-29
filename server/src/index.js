import express from 'express'
import cookieParser from 'cookie-parser'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

import { config, warnEphemeralSecret } from './config.js'
import { logger } from './logger.js'
import { attachAuth, requireAuth, requireCsrf, globalRateLimit, sameSiteGuard } from './middleware.js'
import { asyncHandler, normalizeError } from './http.js'
import { dockerPing, listContainers } from './docker.js'
import { getTs3Service } from './ts3/service.js'
import { history, hostMetrics } from './metrics.js'

import authRoutes from './routes/auth.js'
import overviewRoutes from './routes/overview.js'
import serverRoutes from './routes/server.js'
import containerRoutes from './routes/containers.js'
import logsRoutes from './routes/logs.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const WEB_DIST = path.resolve(ROOT, '..', 'web', 'dist')

const app = express()

app.disable('x-powered-by')
app.set('trust proxy', 'loopback') // 只信任 127.0.0.1 的 X-Forwarded-For（nginx）

// ---------- 安全头 ----------
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ')

app.use((req, res, next) => {
  res.set('Content-Security-Policy', CSP)
  res.set('X-Content-Type-Options', 'nosniff')
  res.set('X-Frame-Options', 'DENY')
  res.set('Referrer-Policy', 'no-referrer')
  res.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), interest-cohort=()')
  res.set('Cross-Origin-Opener-Policy', 'same-origin')
  res.set('Cross-Origin-Resource-Policy', 'same-origin')
  res.set('X-XSS-Protection', '0')
  next()
})

// ---------- 基础中间件 ----------
app.use(cookieParser())
app.use(express.json({ limit: '100kb' }))
app.use(express.urlencoded({ extended: false, limit: '100kb' }))

// 请求日志（不打 body，避免密码落盘）
app.use((req, res, next) => {
  const t0 = Date.now()
  res.on('finish', () => {
    if (req.path.startsWith('/assets/')) return
    logger.info('http', {
      method: req.method,
      path: req.path,
      status: res.statusCode,
      ms: Date.now() - t0,
    })
  })
  next()
})

app.use(globalRateLimit)
app.use(attachAuth)
app.use(sameSiteGuard)

// ---------- 健康检查（公开）----------
app.get(
  '/api/health',
  asyncHandler(async (req, res) => {
    const [ts3, docker] = await Promise.all([
      getTs3Service().ping(),
      dockerPing(),
    ])
    const ok = ts3.ok
    res.status(ok ? 200 : 503).json({
      status: ok ? 'ok' : 'degraded',
      version: config.version,
      uptimeSeconds: Math.floor(process.uptime()),
      ts3,
      docker,
      jwtSecretEphemeral: config.jwt.secretIsEphemeral,
      ts: Date.now(),
    })
  }),
)

// ---------- 认证（登录/登出/me）----------
app.use('/api/auth', authRoutes)

// ---------- 需要登录 + CSRF 的业务接口 ----------
const guarded = express.Router()
guarded.use(requireAuth)
guarded.use(requireCsrf)
guarded.use('/overview', overviewRoutes)
guarded.use('/server', serverRoutes)
guarded.use('/containers', containerRoutes)
guarded.use('/logs', logsRoutes)
app.use('/api', guarded)

// ---------- 静态资源 ----------
if (fs.existsSync(WEB_DIST)) {
  app.use(
    express.static(WEB_DIST, {
      index: false,
      etag: true,
      maxAge: '1h',
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('index.html')) res.set('Cache-Control', 'no-store')
      },
    }),
  )

  // SPA fallback：非 /api 全部交 index.html
  app.get(/^\/(?!api\/).*/, (req, res, next) => {
    if (req.method !== 'GET') return next()
    res.sendFile(path.join(WEB_DIST, 'index.html'), (err) => {
      if (err) next(err)
    })
  })
} else {
  logger.warn('web/dist 不存在，仅提供 API', { path: WEB_DIST })
}

// ---------- 404 (API) ----------
app.use('/api', (req, res) => {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: `接口不存在: ${req.method} ${req.path}` } })
})

// ---------- 统一错误处理 ----------
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const apiErr = normalizeError(err)
  const status = apiErr.status || 500
  const code = apiErr.code || 'INTERNAL'
  const message = apiErr.message || '服务器内部错误'

  if (status >= 500) {
    logger.error('request failed', {
      path: req.path,
      method: req.method,
      code,
      message,
      cause: err?.name,
      stack: err?.stack,
    })
  } else {
    logger.warn('request rejected', { path: req.path, method: req.method, code, message })
  }

  if (res.headersSent) return
  res.status(status).json({
    error: {
      code,
      message,
      ...(apiErr.details ? { details: apiErr.details } : {}),
    },
  })
})

// ---------- 后台采样（保证 history 连续）----------
async function sample() {
  try {
    const [ts3Data, host, containers] = await Promise.allSettled([
      getTs3Service().snapshot(),
      hostMetrics(),
      listContainers(),
    ])
    const snap = ts3Data.status === 'fulfilled' ? ts3Data.value : null
    const hostok = host.status === 'fulfilled' ? host.value : null
    void containers
    history.push({
      t: Date.now(),
      online: snap ? snap.server.onlineClients : 0,
      channels: snap ? snap.server.channels : 0,
      cpu: hostok ? hostok.cpuPercent : 0,
      mem: hostok ? hostok.memPercent : 0,
    })
  } catch (err) {
    logger.warn('sample failed', { message: err.message })
  }
}

warnEphemeralSecret(logger)

const server = app.listen(config.port, config.host, () => {
  logger.info('ts3-panel listening', {
    url: `http://${config.host}:${config.port}`,
    env: config.nodeEnv,
    webDist: fs.existsSync(WEB_DIST) ? WEB_DIST : 'missing',
  })
  sample()
  setInterval(sample, config.metrics.intervalMs).unref()
})

// ---------- 优雅退出 ----------
function shutdown(signal) {
  logger.info('shutting down', { signal })
  server.close(() => process.exit(0))
  setTimeout(() => process.exit(0), 5000).unref()
}

process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT', () => shutdown('SIGINT'))
process.on('unhandledRejection', (reason) => {
  logger.error('unhandledRejection', { reason: String(reason) })
})

export default app

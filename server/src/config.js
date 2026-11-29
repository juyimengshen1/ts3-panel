import crypto from 'node:crypto'
import path from 'node:path'
import { loadEnv, ROOT } from './env.js'

// 首选 runtime.conf（同 format 也作 systemd EnvironmentFile），兼容 .env / env.local
loadEnv(path.join(ROOT, 'runtime.conf'))
loadEnv(path.join(ROOT, 'env.local'))
loadEnv(path.join(ROOT, '.env'))

function bool(v, def = false) {
  if (v === undefined || v === null || v === '') return def
  return /^(1|true|yes|on)$/i.test(String(v))
}

function int(v, def) {
  const n = Number.parseInt(v, 10)
  return Number.isFinite(n) ? n : def
}

const generatedSecret = crypto.randomBytes(48).toString('hex')

export const config = {
  port: int(process.env.PORT, 8090),
  host: process.env.HOST || '127.0.0.1',
  nodeEnv: process.env.NODE_ENV || 'production',
  version: '1.0.0',

  jwt: {
    secret: process.env.JWT_SECRET || generatedSecret,
    secretIsEphemeral: !process.env.JWT_SECRET,
    expiresInMs: int(process.env.JWT_EXPIRES_MS, 2 * 60 * 60 * 1000),
    issuer: 'ts3-panel',
  },

  admin: {
    username: process.env.ADMIN_USER || 'admin',
    passwordHash: process.env.ADMIN_PASSWORD_HASH || '',
  },

  cookie: {
    name: 'ts3p_at',
    csrfName: 'ts3p_csrf',
    secure: bool(process.env.COOKIE_SECURE, false),
    sameSite: 'Strict',
  },

  ts3: {
    host: process.env.TS3_HOST || '127.0.0.1',
    queryPort: int(process.env.TS3_QUERY_PORT, 10011),
    user: process.env.TS3_QUERY_USER || '',
    pass: process.env.TS3_QUERY_PASS || '',
    sid: int(process.env.TS3_SID, 1),
    commandIntervalMs: int(process.env.TS3_CMD_INTERVAL_MS, 350),
    timeoutMs: int(process.env.TS3_TIMEOUT_MS, 8000),
    container: process.env.TS3_CONTAINER || 'teamspeak',
  },

  docker: {
    // 默认空列表 = 不启用容器启停功能，必须在 TS3_ALLOWED_CONTAINERS 显式声明
    allowed: (process.env.TS3_ALLOWED_CONTAINERS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    timeoutMs: int(process.env.DOCKER_TIMEOUT_MS, 8000),
  },

  audit: {
    dir: process.env.AUDIT_DIR
      ? path.resolve(ROOT, process.env.AUDIT_DIR)
      : path.join(ROOT, 'data'),
    maxBytes: int(process.env.AUDIT_MAX_BYTES, 5 * 1024 * 1024),
    keep: int(process.env.AUDIT_KEEP, 5),
  },

  rateLimit: {
    loginWindowMs: 60 * 1000,
    loginMax: int(process.env.LOGIN_RATE_MAX, 5),
    globalWindowMs: 60 * 1000,
    globalMax: int(process.env.GLOBAL_RATE_MAX, 300),
  },

  metrics: {
    intervalMs: 10 * 1000,
    historySize: 360,
  },
}

export function warnEphemeralSecret(logger) {
  if (config.jwt.secretIsEphemeral) {
    logger.warn('JWT_SECRET 未配置，已生成临时随机密钥（重启后所有会话失效）')
  }
  if (!config.admin.passwordHash) {
    logger.error('ADMIN_PASSWORD_HASH 未配置，无法登录，请运行 node src/scripts/hash-password.js')
  }
}

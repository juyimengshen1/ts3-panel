import { execFile } from 'node:child_process'
import { config } from './config.js'
import { logger } from './logger.js'

export class DockerError extends Error {
  constructor(message, code = 'DOCKER_ERROR') {
    super(message)
    this.name = 'DockerError'
    this.code = code
  }
}

const NAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/

/** 防注入：只允许白名单内的容器名 */
export function assertAllowedContainer(name) {
  if (typeof name !== 'string' || !NAME_RE.test(name)) {
    throw new DockerError('容器名不合法', 'VALIDATION_FAILED')
  }
  if (!config.docker.allowed.includes(name)) {
    throw new DockerError(`容器 ${name} 不在允许操作的白名单内`, 'NOT_FOUND')
  }
  return name
}

function runDocker(args, timeoutMs = config.docker.timeoutMs) {
  return new Promise((resolve, reject) => {
    execFile(
      'docker',
      args,
      { timeout: timeoutMs, maxBuffer: 16 * 1024 * 1024, encoding: 'utf8' },
      (err, stdout, stderr) => {
        if (err) {
          const msg = (stderr || err.message || '').trim()
          // 登录会话的补充组可能没带上 docker 组：退回到 `sg docker -c` 再执行一次
          if (/permission denied/i.test(msg) && /docker\.sock/i.test(msg)) {
            const quoted = args.map((a) => `'${String(a).replace(/'/g, `'\\''`)}'`).join(' ')
            execFile(
              'sg',
              ['docker', '-c', `docker ${quoted}`],
              { timeout: timeoutMs, maxBuffer: 16 * 1024 * 1024, encoding: 'utf8' },
              (err2, stdout2, stderr2) => {
                if (err2) {
                  const msg2 = (stderr2 || err2.message || '').trim()
                  logger.warn('docker command failed (sg fallback)', { args: args.join(' '), msg: msg2 })
                  reject(new DockerError(msg2 || 'docker 命令执行失败'))
                  return
                }
                resolve(stdout2)
              },
            )
            return
          }
          logger.warn('docker command failed', { args: args.join(' '), msg })
          reject(new DockerError(msg || 'docker 命令执行失败'))
          return
        }
        resolve(stdout)
      },
    )
  })
}

const UNIT = {
  b: 1,
  kb: 1024,
  kib: 1024,
  mb: 1024 ** 2,
  mib: 1024 ** 2,
  gb: 1024 ** 3,
  gib: 1024 ** 3,
  tb: 1024 ** 4,
  tib: 1024 ** 4,
}

/** "10.04MiB" / "1.925GiB" / "1.28MB" -> bytes */
export function parseSize(str) {
  const m = /^\s*([\d.]+)\s*([a-zA-Z]+)?\s*$/.exec(String(str || ''))
  if (!m) return 0
  const n = Number.parseFloat(m[1])
  if (!Number.isFinite(n)) return 0
  const unit = (m[2] || 'b').toLowerCase()
  return Math.round(n * (UNIT[unit] || 1))
}

function parseIo(str) {
  // "1.28MB / 70.6kB"
  const [a, b] = String(str || '').split('/')
  return { rx: parseSize(a), tx: parseSize(b) }
}

function parsePercent(s) {
  const n = Number.parseFloat(String(s || '').replace('%', ''))
  return Number.isFinite(n) ? n : 0
}

function parsePorts(portsObj) {
  const out = []
  for (const [key, bindings] of Object.entries(portsObj || {})) {
    const m = /^(\d+)\/(\w+)$/.exec(key)
    if (!m) continue
    const containerPort = Number(m[1])
    const protocol = m[2]
    if (!bindings || bindings.length === 0) {
      out.push({ host: containerPort, container: containerPort, hostIp: '', protocol, published: false })
      continue
    }
    for (const b of bindings) {
      out.push({
        host: Number(b.HostPort) || containerPort,
        container: containerPort,
        hostIp: b.HostIp || '',
        protocol,
        published: true,
      })
    }
  }
  return out.sort((a, b) => a.host - b.host)
}

/** docker 容器列表（含 stats，扁平结构直接给前端） */
export async function listContainers() {
  // 1) 列出所有容器 ID
  const idOut = await runDocker(['ps', '-aq', '--no-trunc'])
  const ids = idOut.split('\n').map((s) => s.trim()).filter(Boolean)
  if (ids.length === 0) return []

  // 2) inspect 拿详情（一次调用）
  const inspectOut = await runDocker(['inspect', ...ids])
  let raw = []
  try {
    raw = JSON.parse(inspectOut)
  } catch (err) {
    throw new DockerError(`docker inspect 解析失败: ${err.message}`)
  }

  // 3) stats 一次性拿全部（失败降级）
  const statsMap = new Map()
  try {
    const statsOut = await runDocker([
      'stats',
      '--no-stream',
      '--format',
      '{{.Name}}\u0001{{.CPUPerc}}\u0001{{.MemUsage}}\u0001{{.MemPerc}}\u0001{{.NetIO}}',
    ])
    for (const line of statsOut.split('\n')) {
      if (!line.trim()) continue
      const [name, cpu, memUsage, memPerc, netIO] = line.split('\u0001')
      const [usedStr, limitStr] = String(memUsage || '').split('/')
      const io = parseIo(netIO)
      statsMap.set(name, {
        cpuPercent: parsePercent(cpu),
        memUsageBytes: parseSize(usedStr),
        memLimitBytes: parseSize(limitStr),
        memPercent: parsePercent(memPerc),
        netRxBytes: io.rx,
        netTxBytes: io.tx,
      })
    }
  } catch (err) {
    logger.warn('docker stats failed, degrade gracefully', { message: err.message })
  }

  return raw
    .map((c) => {
      const name = String(c.Name || '').replace(/^\//, '')
      const state = c.State || {}
      const stats = statsMap.get(name) || {
        cpuPercent: 0,
        memUsageBytes: 0,
        memLimitBytes: 0,
        memPercent: 0,
        netRxBytes: 0,
        netTxBytes: 0,
      }
      const startedAt = state.StartedAt ? Date.parse(state.StartedAt) : 0
      const uptimeSeconds =
        state.Running && Number.isFinite(startedAt)
          ? Math.max(0, Math.floor((Date.now() - startedAt) / 1000))
          : 0

      return {
        id: String(c.Id || '').slice(0, 12),
        name,
        image: c.Config?.Image || '',
        state: state.Running ? 'running' : state.Status || 'stopped',
        status: state.Running ? 'running' : state.Status || 'stopped',
        statusText: state.Running ? `运行中 · ${uptimeSeconds}s` : state.Status || '已停止',
        uptimeSeconds,
        restartCount: Number(c.RestartCount) || 0,
        createdAt: c.Created || '',
        ports: parsePorts(c.NetworkSettings?.Ports),
        isTs3: name === config.ts3.container,
        managed: config.docker.allowed.includes(name),
        ...stats,
      }
    })
    .sort((a, b) => {
      if (a.isTs3 !== b.isTs3) return a.isTs3 ? -1 : 1
      return a.name.localeCompare(b.name)
    })
}

const ALLOWED_ACTIONS = new Set(['start', 'stop', 'restart'])

export async function containerAction(name, action) {
  assertAllowedContainer(name)
  if (!ALLOWED_ACTIONS.has(action)) {
    throw new DockerError(`不支持的操作: ${action}`, 'VALIDATION_FAILED')
  }
  await runDocker([action, name], 60 * 1000)
  logger.info('docker action done', { name, action })
  return { name, action, ok: true }
}

/** docker 可用性探测 */
export async function dockerPing() {
  try {
    const out = await runDocker(['version', '--format', '{{.Server.Version}}'], 5000)
    return { ok: true, version: out.trim() }
  } catch (err) {
    return { ok: false, error: err.message }
  }
}

export { NAME_RE }

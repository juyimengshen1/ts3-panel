import net from 'node:net'
import { logger } from '../logger.js'

export class Ts3Error extends Error {
  constructor(id, msg, permId) {
    super(`TS3 error ${id}: ${msg}${permId ? ` (perm ${permId})` : ''}`)
    this.name = 'Ts3Error'
    this.id = Number(id) || 0
    this.msg = msg || ''
    this.permId = permId ? Number(permId) : null
  }
}

/** ServerQuery 转义：反斜杠最优先 */
export function escapeValue(value) {
  return String(value)
    .replace(/\\/g, '\\\\')
    .replace(/\//g, '\\/')
    .replace(/\|/g, '\\p')
    .replace(/ /g, '\\s')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
}

/** 反转义 */
export function unescapeValue(value) {
  let out = ''
  for (let i = 0; i < value.length; i += 1) {
    const ch = value[i]
    if (ch !== '\\') {
      out += ch
      continue
    }
    const next = value[i + 1]
    i += 1
    switch (next) {
      case 's': out += ' '; break
      case 'p': out += '|'; break
      case '/': out += '/'; break
      case '\\': out += '\\'; break
      case 'n': out += '\n'; break
      case 'r': out += '\r'; break
      case 'a': out += '\x07'; break
      case 'b': out += '\b'; break
      case 'f': out += '\f'; break
      case 'v': out += '\v'; break
      default: out += next ?? ''
    }
  }
  return out
}

/** 解析一条记录行（不含 error 段）为记录数组 */
export function parseRecords(line) {
  const clean = line.replace(/^\s+|\s+$/g, '')
  if (!clean) return []
  return clean.split('|').map((chunk) => {
    const rec = {}
    if (!chunk) return rec
    for (const pair of chunk.split(' ')) {
      if (!pair) continue
      const eq = pair.indexOf('=')
      if (eq < 0) {
        rec[unescapeValue(pair)] = ''
        continue
      }
      rec[pair.slice(0, eq)] = unescapeValue(pair.slice(eq + 1))
    }
    return rec
  })
}

function parseErrorSegment(segment) {
  const rec = {}
  const body = segment.replace(/^\s*error\s*/, '')
  for (const pair of body.split(' ')) {
    if (!pair) continue
    const eq = pair.indexOf('=')
    if (eq < 0) continue
    rec[pair.slice(0, eq)] = unescapeValue(pair.slice(eq + 1))
  }
  return rec
}

/**
 * ServerQuery TCP 客户端
 * 设计要点：
 * - 单连接 + 串行队列（一次一条命令）
 * - 命令最小间隔 commandIntervalMs（TS3 flood 保护）
 * - 用「完整响应（以 \n\r 结尾）」为单位入队，欢迎语两行被丢弃
 */
export class Ts3Client {
  constructor(opts = {}) {
    this.host = opts.host || '127.0.0.1'
    this.port = opts.port || 10011
    this.user = opts.user || ''
    this.pass = opts.pass || ''
    this.sid = opts.sid || 1
    this.intervalMs = opts.intervalMs ?? 350
    this.timeoutMs = opts.timeoutMs ?? 8000

    this.socket = null
    this.buffer = ''
    this.connected = false
    this.ready = false
    this.queue = Promise.resolve()
    this.lastSentAt = 0
    this.pending = null
    this.connecting = null
    this.welcomed = false
  }

  _onData(chunk) {
    this.buffer += chunk
    let idx
    while ((idx = this.buffer.indexOf('\n\r')) >= 0) {
      const line = this.buffer.slice(0, idx).replace(/\r$/, '')
      this.buffer = this.buffer.slice(idx + 2)

      if (!this.welcomed) {
        if (line.startsWith('TS3') || line.startsWith('Welcome to the TeamSpeak')) continue
        this.welcomed = true
      }

      const p = this.pending
      if (!p) {
        logger.debug('ts3 unsolicited line', { line: line.slice(0, 120) })
        continue
      }
      p.lines.push(line)
      // ServerQuery 的响应是「数据行 + error 行」；error 行是终止符
      if (/^\s*error\s/.test(line)) {
        this.pending = null
        clearTimeout(p.timer)
        p.resolve(p.lines.join('|'))
      }
    }
  }

  _open() {
    if (this.connecting) return this.connecting
    this.connecting = new Promise((resolve, reject) => {
      const socket = net.createConnection({ host: this.host, port: this.port })
      let done = false
      const timer = setTimeout(() => {
        if (done) return
        done = true
        socket.destroy()
        reject(new Ts3Error(-1, `connect timeout ${this.host}:${this.port}`))
      }, this.timeoutMs)

      socket.setEncoding('utf8')
      socket.setNoDelay(true)

      socket.once('connect', () => {
        clearTimeout(timer)
        if (done) return
        done = true
        this.socket = socket
        this.buffer = ''
        this.welcomed = false
        this.connected = true
        socket.on('data', (c) => this._onData(c))
        socket.on('error', (err) => {
          logger.warn('ts3 socket error', { message: err.message })
          this._failPending(new Ts3Error(-1, `socket error: ${err.message}`))
        })
        socket.on('close', () => {
          this.connected = false
          this.ready = false
          this._failPending(new Ts3Error(-1, 'connection closed'))
        })
        // 等欢迎语收完（最多 1.5s）
        const waitWelcome = Date.now()
        const tick = () => {
          if (this.welcomed || Date.now() - waitWelcome > 1500) resolve()
          else setTimeout(tick, 40)
        }
        tick()
      })

      socket.once('error', (err) => {
        clearTimeout(timer)
        if (done) return
        done = true
        reject(new Ts3Error(-1, `connect failed: ${err.message}`))
      })
    }).finally(() => {
      this.connecting = null
    })
    return this.connecting
  }

  _failPending(err) {
    const p = this.pending
    this.pending = null
    if (p) {
      clearTimeout(p.timer)
      p.reject(err)
    }
  }

  async connect() {
    if (this.connected && this.ready) return
    await this._open()
    if (this.user) {
      await this._raw(`login ${escapeValue(this.user)} ${escapeValue(this.pass)}`)
    }
    await this._raw(`use sid=${this.sid}`)
    this.ready = true
    logger.info('ts3 query ready', { host: this.host, port: this.port, sid: this.sid })
  }

  _raw(cmd) {
    return new Promise((resolve, reject) => {
      if (!this.socket || !this.connected) {
        reject(new Ts3Error(-1, 'not connected'))
        return
      }
      const timer = setTimeout(() => {
        this.pending = null
        reject(new Ts3Error(-1, `command timeout: ${cmd.split(' ')[0]}`))
      }, this.timeoutMs)

      this.pending = { resolve, reject, timer, lines: [] }
      this.lastSentAt = Date.now()
      try {
        this.socket.write(cmd + '\n')
      } catch (err) {
        clearTimeout(timer)
        this.pending = null
        reject(new Ts3Error(-1, `write failed: ${err.message}`))
      }
    })
  }

  async _send(cmd) {
    const wait = this.lastSentAt + this.intervalMs - Date.now()
    if (wait > 0) await new Promise((r) => setTimeout(r, wait))
    return this._raw(cmd)
  }

  /** 执行一条命令，返回 { records, raw, err }；id!=0 抛 Ts3Error */
  command(cmd) {
    const run = async () => {
      if (!this.connected || !this.ready) {
        this.ready = false
        await this.connect()
      }
      const raw = await this._send(cmd)
      const segments = raw.split('|')
      const last = segments[segments.length - 1] || ''
      if (!/^\s*error\s/.test(last)) {
        throw new Ts3Error(-1, `malformed response: ${raw.slice(0, 120)}`)
      }
      const err = parseErrorSegment(last)
      const body = segments.slice(0, -1).join('|')
      if (Number(err.id) !== 0) {
        throw new Ts3Error(err.id, err.msg, findPermId(raw))
      }
      return { records: parseRecords(body), raw }
    }

    const next = this.queue.then(run, run)
    this.queue = next.catch(() => {})
    return next
  }

  async commandOne(cmd) {
    const { records } = await this.command(cmd)
    return records[0] || {}
  }

  close() {
    if (this.socket) {
      try {
        this.socket.end()
      } catch {
        /* ignore */
      }
      this.socket.destroy()
    }
    this.socket = null
    this.connected = false
    this.ready = false
    this.welcomed = false
  }
}

function findPermId(raw) {
  const m = /failed_permid=(\d+)/.exec(raw)
  return m ? Number(m[1]) : null
}

let shared = null

export function getTs3Client(cfg) {
  if (!shared) {
    shared = new Ts3Client({
      host: cfg.host,
      port: cfg.queryPort,
      user: cfg.user,
      pass: cfg.pass,
      sid: cfg.sid,
      intervalMs: cfg.commandIntervalMs,
      timeoutMs: cfg.timeoutMs,
    })
  }
  return shared
}

export default Ts3Client

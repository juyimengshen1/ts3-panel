// 极简 .env 解析（避免额外依赖）
import fs from 'node:fs'
import path from 'node:path'

export function loadEnv(file) {
  try {
    const raw = fs.readFileSync(file, 'utf8')
    for (const line of raw.split(/\r?\n/)) {
      const s = line.trim()
      if (!s || s.startsWith('#')) continue
      const eq = s.indexOf('=')
      if (eq <= 0) continue
      const key = s.slice(0, eq).trim()
      let val = s.slice(eq + 1).trim()
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1)
      }
      if (!(key in process.env)) process.env[key] = val
    }
  } catch {
    /* 无 .env 时静默，走默认值 */
  }
}

export function readServiceName() {
  try {
    return fs.readFileSync('/etc/hostname', 'utf8').trim()
  } catch {
    return 'unknown'
  }
}

export const ROOT = path.resolve(new URL('..', import.meta.url).pathname)

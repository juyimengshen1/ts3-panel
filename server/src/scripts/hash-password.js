import crypto from 'node:crypto'

/**
 * 用法：node src/scripts/hash-password.js 'YourPassword'
 * 输出形如 scrypt$N$r$p$salt$hash，可直接写入 .env 的 ADMIN_PASSWORD_HASH
 */
const N = 16384
const r = 8
const p = 1
const KEYLEN = 32

export function hashPassword(password) {
  const salt = crypto.randomBytes(16)
  const hash = crypto.scryptSync(password, salt, KEYLEN, { N, r, p, maxmem: 64 * 1024 * 1024 })
  return `scrypt$${N}$${r}$${p}$${salt.toString('hex')}$${hash.toString('hex')}`
}

export function verifyPassword(password, stored) {
  try {
    const parts = String(stored).split('$')
    if (parts.length !== 6 || parts[0] !== 'scrypt') return false
    const [, n, rr, pp, saltHex, hashHex] = parts
    const salt = Buffer.from(saltHex, 'hex')
    const expected = Buffer.from(hashHex, 'hex')
    const actual = crypto.scryptSync(password, salt, expected.length, {
      N: Number(n),
      r: Number(rr),
      p: Number(pp),
      maxmem: 64 * 1024 * 1024,
    })
    return crypto.timingSafeEqual(expected, actual)
  } catch {
    return false
  }
}

// 直接执行时作为 CLI
if (process.argv[1] && process.argv[1].endsWith('hash-password.js')) {
  const pw = process.argv[2]
  if (!pw) {
    process.stderr.write('用法: node src/scripts/hash-password.js <password>\n')
    process.exit(1)
  }
  process.stdout.write(hashPassword(pw) + '\n')
}

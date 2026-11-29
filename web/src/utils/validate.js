/** 前端校验（与后端 validate.js 保持同口径） */

/** 服务器名/频道名：1–64 字符，不允许纯空白与控制字符 */
export function isValidServerName(v) {
  const s = String(v ?? '')
  if (s.length < 1 || s.length > 64) return false
  if (!s.trim()) return false
  return !/[\u0000-\u001f\u007f]/.test(s)
}

/** 密码：≤64 字符；空串表示不设置/清除 */
export function isValidPassword(v) {
  const s = String(v ?? '')
  return s.length <= 64 && !/[\u0000-\u001f\u007f]/.test(s)
}

/** 正整数 */
export function isPositiveInt(v) {
  const n = Number(v)
  return Number.isInteger(n) && n > 0
}

/** 非负整数 */
export function isNonNegativeInt(v) {
  const n = Number(v)
  return Number.isInteger(n) && n >= 0
}

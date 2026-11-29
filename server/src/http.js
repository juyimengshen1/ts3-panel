export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    if (details) this.details = details
  }
}

export const errors = {
  validation: (message = '参数校验失败', details) => new ApiError(400, 'VALIDATION_FAILED', message, details),
  unauthorized: (message = '未登录或登录已过期') => new ApiError(401, 'UNAUTHORIZED', message),
  invalidCredentials: (message = '用户名或密码错误') => new ApiError(401, 'INVALID_CREDENTIALS', message),
  forbidden: (message = '没有权限执行该操作') => new ApiError(403, 'FORBIDDEN', message),
  csrfFailed: (message = 'CSRF 校验失败，请刷新页面重试') => new ApiError(403, 'CSRF_FAILED', message),
  notFound: (message = '资源不存在') => new ApiError(404, 'NOT_FOUND', message),
  conflict: (message = '资源冲突') => new ApiError(409, 'CONFLICT', message),
  rateLimited: (message = '请求过于频繁，请稍后再试') => new ApiError(429, 'RATE_LIMITED', message),
  tooManyAttempts: (message = '登录尝试次数过多，请 1 分钟后再试') =>
    new ApiError(429, 'TOO_MANY_ATTEMPTS', message),
  ts3: (message = 'TeamSpeak 查询失败') => new ApiError(502, 'TS3_ERROR', message),
  docker: (message = 'Docker 操作失败') => new ApiError(502, 'DOCKER_ERROR', message),
  internal: (message = '服务器内部错误') => new ApiError(500, 'INTERNAL', message),
}

/**
 * 把内部模块抛出的原生错误统一翻译成带 HTTP 状态码的 ApiError。
 * DockerError / Ts3Error 只带 `code` / `id`，没有 status，若不翻译会被当成 500。
 */
const TS3_ERROR_MAP = new Map([
  // 权限
  [2568, [403, 'FORBIDDEN', 'ServerQuery 账号缺少该操作的权限']],
  [2564, [403, 'FORBIDDEN', 'ServerQuery 账号缺少该操作的权限']],
  // 槽位/许可证
  [2817, [409, 'CONFLICT', 'TS3 许可证限制：无法把最大人数设得更高']],
  [1210, [409, 'CONFLICT', 'TS3 许可证限制：该操作超出允许范围']],
  // 客户端
  [512, [404, 'NOT_FOUND', '客户端不存在或已离线']],
  [1541, [404, 'NOT_FOUND', '客户端不存在或已离线']],
  [3329, [404, 'NOT_FOUND', '客户端不存在或已离线']],
  // 频道
  [1540, [404, 'NOT_FOUND', '目标对象不存在或参数无法解析']],
  [768, [404, 'NOT_FOUND', '频道不存在']],
  [769, [404, 'NOT_FOUND', '频道不存在']],
  [771, [409, 'CONFLICT', '频道名称已被占用']],
  [775, [409, 'CONFLICT', '默认频道不能删除']],
  [1797, [400, 'VALIDATION_FAILED', '频道名称不合法']],
])

export function normalizeError(err) {
  if (err instanceof ApiError) return err

  // DockerError / 自定义错误：只带 code
  if (err && typeof err.code === 'string' && !err.status) {
    if (err.code === 'VALIDATION_FAILED') return new ApiError(400, 'VALIDATION_FAILED', err.message)
    if (err.code === 'NOT_FOUND') return new ApiError(404, 'NOT_FOUND', err.message)
    if (err.code === 'CONFLICT') return new ApiError(409, 'CONFLICT', err.message)
    if (err.code === 'DOCKER_ERROR') return new ApiError(502, 'DOCKER_ERROR', err.message)
    if (err.code === 'TS3_ERROR') return new ApiError(502, 'TS3_ERROR', err.message)
    if (err.code === 'ETIMEDOUT' || err.code === 'ECONNREFUSED' || err.code === 'EHOSTUNREACH') {
      return new ApiError(502, 'TS3_ERROR', '无法连接到 TS3 ServerQuery')
    }
  }

  // Ts3Error：按 TS3 错误号映射语义状态码
  if (err && err.name === 'Ts3Error') {
    const mapped = TS3_ERROR_MAP.get(Number(err.id))
    if (mapped) {
      const [status, code, message] = mapped
      return new ApiError(status, code, message, { ts3ErrorId: err.id, ts3Message: err.msg })
    }
    return new ApiError(502, 'TS3_ERROR', err.message, { ts3ErrorId: err.id, ts3Message: err.msg })
  }

  if (err && err.name === 'ZodError') {
    return new ApiError(400, 'VALIDATION_FAILED', '参数校验失败', err.issues)
  }

  return new ApiError(500, 'INTERNAL', '服务器内部错误')
}

/** 包装 async handler，错误转发给 express 错误中间件 */
export function asyncHandler(fn) {
  return function wrapped(req, res, next) {
    Promise.resolve(fn(req, res, next)).catch(next)
  }
}

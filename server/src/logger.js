const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 }

function ts() {
  return new Date().toISOString()
}

function emit(level, msg, extra) {
  const line = { ts: ts(), level, msg }
  if (extra && typeof extra === 'object') {
    for (const [k, v] of Object.entries(extra)) {
      if (v instanceof Error) line[k] = { name: v.name, message: v.message, code: v.code, stack: v.stack }
      else line[k] = v
    }
  }
  const out = JSON.stringify(line)
  if (LEVELS[level] >= LEVELS.warn) process.stderr.write(out + '\n')
  else process.stdout.write(out + '\n')
}

export const logger = {
  debug: (msg, extra) => emit('debug', msg, extra),
  info: (msg, extra) => emit('info', msg, extra),
  warn: (msg, extra) => emit('warn', msg, extra),
  error: (msg, extra) => emit('error', msg, extra),
  child: () => logger,
}

export default logger

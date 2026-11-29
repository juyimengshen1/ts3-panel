import fs from 'node:fs/promises'
import os from 'node:os'
import { config } from './config.js'

function toPercent(part, total) {
  if (!total) return 0
  return Math.round((part / total) * 1000) / 10
}

async function readProcStat() {
  const raw = await fs.readFile('/proc/stat', 'utf8')
  const line = raw.split('\n').find((l) => l.startsWith('cpu '))
  if (!line) return null
  const nums = line.trim().split(/\s+/).slice(1).map(Number)
  const idle = nums[3] + (nums[4] || 0)
  const total = nums.reduce((a, b) => a + b, 0)
  return { idle, total }
}

let lastCpu = null

/** CPU 使用率（两次采样差分） */
export async function cpuUsage() {
  const cur = await readProcStat()
  if (!cur) return { percent: 0, cores: os.cpus().length }
  let percent = 0
  if (lastCpu) {
    const idleDiff = cur.idle - lastCpu.idle
    const totalDiff = cur.total - lastCpu.total
    if (totalDiff > 0) percent = Math.round((1 - idleDiff / totalDiff) * 1000) / 10
  }
  lastCpu = cur
  return { percent, cores: os.cpus().length }
}

/** 主机指标（扁平结构，直接喂给前端） */
export async function hostMetrics() {
  const cpu = await cpuUsage()
  const memTotal = os.totalmem()
  const memFree = os.freemem()
  const memUsed = memTotal - memFree

  let diskTotal = 0
  let diskUsed = 0
  try {
    const st = await fs.statfs('/')
    diskTotal = st.blocks * st.bsize
    const free = st.bavail * st.bsize
    diskUsed = diskTotal - free
  } catch {
    /* ignore */
  }

  const load = os.loadavg()

  return {
    hostname: os.hostname(),
    platform: `${os.type()} ${os.release()}`,
    arch: os.arch(),
    uptimeSeconds: Math.floor(os.uptime()),
    cpuCount: cpu.cores,
    cpuModel: os.cpus()[0]?.model || '',
    cpuPercent: cpu.percent,
    loadavg: [r2(load[0]), r2(load[1]), r2(load[2])],
    memUsed,
    memTotal,
    memPercent: toPercent(memUsed, memTotal),
    diskUsed,
    diskTotal,
    diskPercent: toPercent(diskUsed, diskTotal),
    nodeVersion: process.version,
    processMem: process.memoryUsage().rss,
    processUptime: Math.floor(process.uptime()),
  }
}

function r2(n) {
  return Math.round(n * 100) / 100
}

/** 环形历史缓冲，供概览曲线使用 */
export class HistoryBuffer {
  constructor(size = config.metrics.historySize) {
    this.size = size
    this.points = []
  }

  push(point) {
    this.points.push(point)
    if (this.points.length > this.size) this.points.shift()
  }

  all() {
    return this.points.slice()
  }

  get last() {
    return this.points[this.points.length - 1] || null
  }
}

export const history = new HistoryBuffer()

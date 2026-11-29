import { Router } from 'express'
import { asyncHandler } from '../http.js'
import { getTs3Service } from '../ts3/service.js'
import { listContainers, dockerPing } from '../docker.js'
import { hostMetrics, history } from '../metrics.js'
import { recentAudit } from '../audit.js'
import { config } from '../config.js'
import { logger } from '../logger.js'

const router = Router()

/** 概览：server + clients + channels + container + host + history + warnings */
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const ts3 = getTs3Service()
    const warnings = []

    let snap = null
    try {
      snap = await ts3.snapshot()
    } catch (err) {
      logger.warn('overview ts3 failed', { message: err.message })
      warnings.push(`TeamSpeak 查询失败：${err.message}`)
    }

    let container = null
    try {
      const list = await listContainers()
      const target = list.find((c) => c.name === config.ts3.container)
      if (target) {
        const { statusText, createdAt, ports, isTs3, managed, ...rest } = target
        container = { ...rest, ports }
      } else {
        warnings.push(`未找到容器 ${config.ts3.container}`)
      }
    } catch (err) {
      warnings.push(`Docker 查询失败：${err.message}`)
    }

    let host = null
    try {
      host = await hostMetrics()
    } catch (err) {
      warnings.push(`主机指标采集失败：${err.message}`)
    }

    history.push({
      t: Date.now(),
      online: snap ? snap.server.onlineClients : 0,
      channels: snap ? snap.server.channels : 0,
      cpu: host ? host.cpuPercent : 0,
      mem: host ? host.memPercent : 0,
    })

    res.json({
      ts: Date.now(),
      server: snap ? snap.server : null,
      clients: snap ? snap.clients : [],
      channels: snap ? snap.channels : [],
      container,
      host,
      history: history.all(),
      warnings,
    })
  }),
)

/** 最近审计（仪表盘侧栏） */
router.get(
  '/recent-audit',
  asyncHandler(async (req, res) => {
    const limit = Math.min(Math.max(Number(req.query.limit) || 10, 1), 50)
    res.json({ items: await recentAudit(limit) })
  }),
)

export default router

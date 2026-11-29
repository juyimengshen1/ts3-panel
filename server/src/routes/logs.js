import { Router } from 'express'
import { asyncHandler } from '../http.js'
import { queryLogs, exportLogs, actionCatalog, writeAudit } from '../audit.js'

const router = Router()

router.get(
  '/actions',
  asyncHandler(async (req, res) => {
    res.json({ actions: actionCatalog() })
  }),
)

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const result = await queryLogs({
      page: req.query.page,
      pageSize: req.query.pageSize,
      q: req.query.q,
      action: req.query.action,
      level: req.query.level,
      result: req.query.result,
      from: req.query.from,
      to: req.query.to,
    })
    res.json(result)
  }),
)

router.get(
  '/export',
  asyncHandler(async (req, res) => {
    const format = req.query.format === 'csv' ? 'csv' : 'json'
    const { contentType, body } = await exportLogs({
      format,
      q: req.query.q,
      action: req.query.action,
      level: req.query.level,
      result: req.query.result,
      from: req.query.from,
      to: req.query.to,
    })
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
    res.set('Content-Type', contentType)
    res.set('Content-Disposition', `attachment; filename="audit-${stamp}.${format}"`)
    res.send(body)

    writeAudit({
      action: 'logs.export',
      username: req.auth?.username || 'anonymous',
      target: `format:${format}`,
      result: 'success',
      detail: { filters: { q: req.query.q, action: req.query.action, level: req.query.level } },
      ip: req.clientIp,
      userAgent: req.get('user-agent'),
    })
  }),
)

export default router

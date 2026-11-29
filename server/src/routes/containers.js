import { Router } from 'express'
import { asyncHandler, errors } from '../http.js'
import { listContainers, containerAction, dockerPing, assertAllowedContainer } from '../docker.js'
import { writeAudit } from '../audit.js'

const router = Router()

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const [containers, docker] = await Promise.all([listContainers(), dockerPing()])
    res.json({ containers, docker })
  }),
)

router.post(
  '/:name/:action',
  asyncHandler(async (req, res) => {
    const { name, action } = req.params
    assertAllowedContainer(name)
    if (!['start', 'stop', 'restart'].includes(action)) {
      throw errors.validation('只支持 start / stop / restart')
    }

    try {
      await containerAction(name, action)
    } catch (err) {
      writeAudit({
        action: `container.${action}`,
        username: req.auth?.username || 'anonymous',
        target: name,
        result: 'fail',
        level: 'error',
        detail: { error: err.message },
        ip: req.clientIp,
        userAgent: req.get('user-agent'),
      })
      if (err.code === 'VALIDATION_FAILED' || err.code === 'NOT_FOUND') {
        throw errors.validation(err.message)
      }
      throw errors.docker(err.message)
    }

    writeAudit({
      action: `container.${action}`,
      username: req.auth?.username || 'anonymous',
      target: name,
      result: 'success',
      detail: { action },
      ip: req.clientIp,
      userAgent: req.get('user-agent'),
    })

    res.json({ ok: true, name, action })
  }),
)

export default router

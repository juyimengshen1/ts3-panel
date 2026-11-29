import { Router } from 'express'
import { asyncHandler, errors } from '../http.js'
import { getTs3Service } from '../ts3/service.js'
import { writeAudit } from '../audit.js'
import { assertInt, assertString } from '../validate.js'

const router = Router()

/** 服务器信息（ServerView 顶部状态条 + 表单基线） */
router.get(
  '/info',
  asyncHandler(async (req, res) => {
    const { server } = await getTs3Service().snapshot()
    res.json({ server })
  }),
)

/** 服务器设置 */
router.get(
  '/settings',
  asyncHandler(async (req, res) => {
    const settings = await getTs3Service().settings()
    res.json({ settings })
  }),
)

/** 更新设置 */
router.put(
  '/settings',
  asyncHandler(async (req, res) => {
    const body = req.body || {}
    const patch = {}

    if (body.name !== undefined) {
      patch.name = assertString(body.name, 'name', { min: 1, max: 64 })
    }
    if (body.welcomeMessage !== undefined) {
      patch.welcomeMessage = assertString(body.welcomeMessage, 'welcomeMessage', { min: 0, max: 512 })
    }
    if (body.maxClients !== undefined) {
      patch.maxClients = assertInt(body.maxClients, 'maxClients', { min: 1, max: 1024 })
    }
    if (body.password !== undefined) {
      patch.password = assertString(body.password, 'password', { min: 0, max: 64 })
    }
    if (Object.keys(patch).length === 0) {
      throw errors.validation('没有可更新的字段')
    }

    const server = await getTs3Service().updateSettings(patch)
    const auditDetail = { ...patch }
    if ('password' in auditDetail) auditDetail.password = patch.password ? '***' : '(清除)'

    writeAudit({
      action: 'server.settings.update',
      username: req.auth?.username,
      target: `server:${server.name}`,
      result: 'success',
      detail: auditDetail,
      ip: req.clientIp,
      userAgent: req.headers['user-agent'],
    })

    res.json({ settings: server })
  }),
)

/** 广播 */
router.post(
  '/broadcast',
  asyncHandler(async (req, res) => {
    const { message, mode = 2, targetClid = 0 } = req.body || {}
    const msg = assertString(message, 'message', { min: 1, max: 1024 })
    const m = assertInt(mode, 'mode', { min: 1, max: 3 })
    const tc = targetClid === null || targetClid === undefined ? 0 : assertInt(targetClid, 'targetClid', { min: 0 })

    await getTs3Service().broadcast(msg, m, tc)

    writeAudit({
      action: 'server.broadcast',
      username: req.auth?.username,
      target: `mode:${m}`,
      result: 'success',
      detail: { message: msg.slice(0, 200), mode: m, targetClid: tc || undefined },
      ip: req.clientIp,
      userAgent: req.headers['user-agent'],
    })

    res.json({ sent: true })
  }),
)

/** 在线客户端 */
router.get(
  '/clients',
  asyncHandler(async (req, res) => {
    const { clients } = await getTs3Service().snapshot()
    res.json({ clients })
  }),
)

/** 踢出 */
router.post(
  '/clients/:clid/kick',
  asyncHandler(async (req, res) => {
    const clid = assertInt(req.params.clid, 'clid', { min: 1 })
    const { reason = '', kickFromChannel = false } = req.body || {}
    const r = reason === '' ? '' : assertString(reason, 'reason', { min: 0, max: 200 })

    const client = await requireClient(clid)
    await getTs3Service().kick(clid, { reason: r, kickFromChannel: Boolean(kickFromChannel) })

    writeAudit({
      action: 'client.kick',
      username: req.auth?.username,
      target: `client:${client.nickname || clid}`,
      result: 'success',
      detail: { clid, reason: r || undefined, kickFromChannel: Boolean(kickFromChannel) },
      ip: req.clientIp,
      userAgent: req.headers['user-agent'],
    })

    res.json({ clid, kicked: true })
  }),
)

/** 封禁 */
router.post(
  '/clients/:clid/ban',
  asyncHandler(async (req, res) => {
    const clid = assertInt(req.params.clid, 'clid', { min: 1 })
    const { durationSeconds = 3600, reason = '' } = req.body || {}
    const dur = assertInt(durationSeconds, 'durationSeconds', { min: 0, max: 31536000 })
    const r = reason === '' ? '' : assertString(reason, 'reason', { min: 0, max: 200 })

    const client = await requireClient(clid)
    const out = await getTs3Service().ban(clid, { durationSeconds: dur, reason: r })

    writeAudit({
      action: 'client.ban',
      username: req.auth?.username,
      target: `client:${client.nickname || clid}`,
      result: 'success',
      detail: { clid, durationSeconds: dur, reason: r || undefined, banId: out.banId || undefined },
      ip: req.clientIp,
      userAgent: req.headers['user-agent'],
    })

    res.json({ clid, banned: true, banId: out.banId })
  }),
)

/** 移动到频道 */
router.post(
  '/clients/:clid/move',
  asyncHandler(async (req, res) => {
    const clid = assertInt(req.params.clid, 'clid', { min: 1 })
    const channelId = assertInt((req.body || {}).channelId, 'channelId', { min: 1 })

    const client = await requireClient(clid)
    const channel = await requireChannel(channelId)
    await getTs3Service().move(clid, channelId)

    writeAudit({
      action: 'client.move',
      username: req.auth?.username,
      target: `client:${client.nickname || clid}`,
      result: 'success',
      detail: { clid, channelId, channelName: channel.name },
      ip: req.clientIp,
      userAgent: req.headers['user-agent'],
    })

    res.json({ clid, channelId, moved: true })
  }),
)

/** 频道列表 */
router.get(
  '/channels',
  asyncHandler(async (req, res) => {
    const { channels } = await getTs3Service().snapshot()
    res.json({ channels })
  }),
)

/** 新建频道 */
router.post(
  '/channels',
  asyncHandler(async (req, res) => {
    const { name, parentId = 0, topic = '', maxClients = -1, password = '' } = req.body || {}
    const n = assertString(name, 'name', { min: 1, max: 64 })
    const pid = assertInt(parentId, 'parentId', { min: 0 })
    const tp = topic === '' ? '' : assertString(topic, 'topic', { min: 0, max: 512 })
    const mc = assertInt(maxClients, 'maxClients', { min: -1, max: 1024 })
    const pw = password === '' ? '' : assertString(password, 'password', { min: 0, max: 64 })

    const out = await getTs3Service().createChannel({ name: n, parentId: pid, topic: tp, maxClients: mc, password: pw })

    writeAudit({
      action: 'channel.create',
      username: req.auth?.username,
      target: `channel:${n}`,
      result: 'success',
      detail: { cid: out.cid, name: n, parentId: pid, password: pw ? '***' : undefined },
      ip: req.clientIp,
      userAgent: req.headers['user-agent'],
    })

    res.status(201).json({ channel: { cid: out.cid, name: n } })
  }),
)

/** 删除频道 */
router.delete(
  '/channels/:cid',
  asyncHandler(async (req, res) => {
    const cid = assertInt(req.params.cid, 'cid', { min: 1 })
    const channel = await requireChannel(cid)
    await getTs3Service().deleteChannel(cid)

    writeAudit({
      action: 'channel.delete',
      username: req.auth?.username,
      target: `channel:${channel?.name || cid}`,
      result: 'success',
      detail: { cid },
      ip: req.clientIp,
      userAgent: req.headers['user-agent'],
    })

    res.json({ cid, deleted: true })
  }),
)

/** 修改频道 */
router.put(
  '/channels/:cid',
  asyncHandler(async (req, res) => {
    const cid = assertInt(req.params.cid, 'cid', { min: 1 })
    const body = req.body || {}
    const patch = {}
    if (body.name !== undefined) patch.name = assertString(body.name, 'name', { min: 1, max: 64 })
    if (body.topic !== undefined) patch.topic = assertString(body.topic, 'topic', { min: 0, max: 512 })
    if (body.maxClients !== undefined) patch.maxClients = assertInt(body.maxClients, 'maxClients', { min: -1, max: 1024 })
    if (body.password !== undefined) patch.password = assertString(body.password, 'password', { min: 0, max: 64 })
    if (Object.keys(patch).length === 0) throw errors.validation('没有可更新的字段')

    const channel = await requireChannel(cid)
    await getTs3Service().editChannel(cid, patch)

    writeAudit({
      action: 'channel.update',
      username: req.auth?.username,
      target: `channel:${channel?.name || cid}`,
      result: 'success',
      detail: { cid, ...patch, password: patch.password !== undefined ? '***' : undefined },
      ip: req.clientIp,
      userAgent: req.headers['user-agent'],
    })

    res.json({ cid, updated: true })
  }),
)


/**
 * 目标客户端必须在线：ServerQuery 对不存在的 clid 只会返回 1540 convert error，
 * 语义模糊，因此在最靠前的位置先按快照判定，给出 404 + 明确中文提示。
 */
async function requireClient(clid) {
  const { clients } = await getTs3Service().snapshot()
  const client = clients.find((c) => c.clid === clid)
  if (!client) throw errors.notFound('客户端不存在或已离线')
  return client
}

async function requireChannel(cid) {
  const { channels } = await getTs3Service().snapshot()
  const channel = channels.find((c) => c.cid === cid)
  if (!channel) throw errors.notFound('频道不存在')
  return channel
}


export default router

import { getTs3Client, escapeValue, Ts3Error } from './client.js'
import { config } from '../config.js'

function int(v, def = 0) {
  const n = Number.parseInt(v, 10)
  return Number.isFinite(n) ? n : def
}

function isQuery(c) {
  return int(c.client_type, 0) === 1
}

/**
 * TS3 ServerQuery 业务封装。
 * 注意：TS3 的 client_* / virtualserver_* 字段都是字符串，这里统一转成前端要的扁平结构。
 */
export class Ts3Service {
  constructor() {
    this.client = getTs3Client(config.ts3)
  }

  async serverInfoRaw() {
    const { records } = await this.client.command('serverinfo')
    return records[0] || {}
  }

  async clientListRaw() {
    // -info 才会返回 client_platform / client_version / 静音状态等字段
    const { records } = await this.client.command('clientlist -uid -away -voice -groups -times -info')
    return records
  }

  async channelListRaw() {
    const { records } = await this.client.command('channellist -topic -flags -voice -limits -icon')
    return records
  }

  /** 频道（前端字段：cid/name/clients/maxClients/topic/passwordProtected） */
  toChannel(ch) {
    return {
      cid: int(ch.cid),
      pid: int(ch.pid, 0),
      name: ch.channel_name || '',
      topic: ch.channel_topic || '',
      clients: int(ch.total_clients, 0),
      maxClients: int(ch.channel_maxclients, -1),
      order: int(ch.channel_order, 0),
      passwordProtected: ch.channel_flag_password === '1',
      permanent: ch.channel_flag_permanent === '1',
      defaultChannel: ch.channel_flag_default === '1',
      codec: int(ch.channel_codec, 0),
    }
  }

  /** 客户端（前端字段：clid/nickname/cid/channelName/platform/connectedSeconds/idleSeconds/isQuery） */
  toClient(c, channelMap) {
    const cid = int(c.cid)
    const ch = channelMap ? channelMap.get(cid) : null
    // connection_connected_time 只有 clientinfo 才有；clientlist 用 client_lastconnected（Unix 秒）
    // 兜底逻辑：优先用 connection_connected_time（毫秒），否则 now - client_lastconnected
    const rawMs = int(c.connection_connected_time, 0)
    const lastConnected = int(c.client_lastconnected, 0)
    const nowSec = Math.floor(Date.now() / 1000)
    const connectedSeconds = rawMs > 0
      ? Math.floor(rawMs / 1000)
      : lastConnected > 0
        ? Math.max(0, nowSec - lastConnected)
        : 0
    return {
      clid: int(c.clid),
      nickname: c.client_nickname || '',
      cid,
      channelName: ch ? ch.channel_name || '' : '',
      platform: c.client_platform || '',
      version: c.client_version || '',
      country: c.client_country || '',
      databaseId: int(c.client_database_id, 0),
      uniqueId: c.client_unique_identifier || '',
      connectedSeconds,
      idleSeconds: Math.floor(int(c.client_idle_time, 0) / 1000),
      isQuery: isQuery(c),
      away: c.client_away === '1',
      awayMessage: c.client_away_message || '',
      inputMuted: c.client_input_muted === '1',
      outputMuted: c.client_output_muted === '1',
      recording: c.client_is_recording === '1',
      channelGroupId: int(c.client_channel_group_id, 0),
      serverGroups: (c.client_servergroups || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => int(s, 0)),
    }
  }

  /** 概览 / 设置页共用：server + clients + channels */
  async snapshot() {
    const [info, clientsRaw, channelsRaw] = await Promise.all([
      this.serverInfoRaw(),
      this.clientListRaw(),
      this.channelListRaw(),
    ])

    const channels = channelsRaw.map((ch) => this.toChannel(ch))
    const channelMap = new Map(channelsRaw.map((ch) => [int(ch.cid), ch]))
    const all = clientsRaw.map((c) => this.toClient(c, channelMap))
    const clients = all.filter((c) => !c.isQuery)
    const queryClients = all.length - clients.length

    // TS3 的 channellist.total_clients 含 ServerQuery 连接（client_type=1），
    // 会和「在线人数」（已剔除 query）产生口径差。这里按 clientlist 里的
    // 非查询客户端重新聚合一遍，保证频道人数与服务器在线人数同一口径。
    const perChannel = new Map()
    for (const c of clients) {
      perChannel.set(c.cid, (perChannel.get(c.cid) || 0) + 1)
    }
    for (const ch of channels) {
      ch.clients = perChannel.get(ch.cid) || 0
    }

    const server = {
      sid: int(info.virtualserver_id, 1),
      name: info.virtualserver_name || '',
      port: int(info.virtualserver_port, 9987),
      status: info.virtualserver_status || 'online',
      onlineClients: clients.length,
      maxClients: int(info.virtualserver_maxclients, 32),
      channels: channels.length,
      queryClients,
      uptimeSeconds: int(info.virtualserver_uptime, 0),
      version: info.virtualserver_version || '',
      platform: info.virtualserver_platform || '',
      passwordProtected: info.virtualserver_flag_password === '1',
      welcomeMessage: info.virtualserver_welcomemessage || '',
      hostMessage: info.virtualserver_hostmessage || '',
      hostMessageMode: int(info.virtualserver_hostmessage_mode, 0),
      defaultServerGroup: int(info.virtualserver_default_server_group, 0),
      defaultChannelGroup: int(info.virtualserver_default_channel_group, 0),
      createdAt: int(info.virtualserver_created, 0),
    }

    return { server, clients, channels, queryClients, raw: { info, clientsRaw, channelsRaw } }
  }

  /** 服务器设置（ServerView 的表单字段） */
  async settings() {
    const { server } = await this.snapshot()
    return {
      name: server.name,
      welcomeMessage: server.welcomeMessage,
      maxClients: server.maxClients,
      passwordProtected: server.passwordProtected,
      port: server.port,
      hostMessage: server.hostMessage,
      hostMessageMode: server.hostMessageMode,
      defaultServerGroup: server.defaultServerGroup,
      defaultChannelGroup: server.defaultChannelGroup,
    }
  }

  /**
   * 更新服务器设置
   * patch: { name?, welcomeMessage?, maxClients?, password?(空串=清除) }
   */
  async updateSettings(patch) {
    const parts = []
    if (typeof patch.name === 'string' && patch.name.length > 0) {
      parts.push(`virtualserver_name=${escapeValue(patch.name)}`)
    }
    if (typeof patch.welcomeMessage === 'string') {
      parts.push(`virtualserver_welcomemessage=${escapeValue(patch.welcomeMessage)}`)
    }
    if (Number.isInteger(patch.maxClients)) {
      parts.push(`virtualserver_maxclients=${patch.maxClients}`)
    }
    if (typeof patch.password === 'string') {
      // 空串代表清除密码
      parts.push(`virtualserver_password=${patch.password ? escapeValue(patch.password) : ''}`)
    }
    if (parts.length === 0) return this.settings()
    await this.client.command(`serveredit ${parts.join(' ')}`)
    return this.settings()
  }

  /** 广播：mode 2=全体 server，1=当前频道，3=指定客户端 */
  async broadcast(message, mode = 2, targetClid = 0) {
    const msg = escapeValue(message)
    if (Number(mode) === 3) {
      await this.client.command(`sendtextmessage targetmode=1 target=${int(targetClid)} msg=${msg}`)
    } else if (Number(mode) === 1) {
      // 服务器频道消息：targetmode=2 需要 cid；先取虚拟服务器默认频道
      const { server } = await this.snapshot()
      const { records } = await this.client.command('channellist')
      const cid = int(records[0]?.cid, 1)
      void server
      await this.client.command(`sendtextmessage targetmode=2 target=${cid} msg=${msg}`)
    } else {
      await this.client.command(`sendtextmessage targetmode=3 target=0 msg=${msg}`)
    }
    return { sent: true }
  }

  /** 踢出：kickFromChannel=false 用 clientkick reasonid=5（踢出服务器） */
  async kick(clid, { reason = '', kickFromChannel = false } = {}) {
    const reasonId = kickFromChannel ? 4 : 5
    const parts = [`clid=${int(clid)}`, `reasonid=${reasonId}`]
    if (reason) parts.push(`msg=${escapeValue(reason)}`)
    await this.client.command(`clientkick ${parts.join(' ')}`)
    return { clid: int(clid) }
  }

  /** 封禁：durationSeconds=0 表示永久 */
  async ban(clid, { durationSeconds = 3600, reason = '' } = {}) {
    const parts = [`clid=${int(clid)}`, `time=${int(durationSeconds)}`]
    if (reason) parts.push(`banreason=${escapeValue(reason)}`)
    const { records } = await this.client.command(`banclient ${parts.join(' ')}`)
    return { clid: int(clid), banId: int(records[0]?.banid, 0) }
  }

  async move(clid, channelId) {
    await this.client.command(`clientmove clid=${int(clid)} cid=${int(channelId)}`)
    return { clid: int(clid), cid: int(channelId) }
  }

  async createChannel({ name, parentId = 0, topic = '', maxClients = -1, password = '' }) {
    const parts = [`channel_name=${escapeValue(name)}`]
    if (int(parentId) > 0) parts.push(`cpid=${int(parentId)}`)
    if (topic) parts.push(`channel_topic=${escapeValue(topic)}`)
    if (int(maxClients) > 0) parts.push(`channel_maxclients=${int(maxClients)}`)
    if (password) parts.push(`channel_password=${escapeValue(password)}`)
    parts.push('channel_flag_permanent=1')
    const { records } = await this.client.command(`channelcreate ${parts.join(' ')}`)
    return { cid: int(records[0]?.cid, 0), name }
  }

  async deleteChannel(cid) {
    // force=1：即使频道有人也强制删除（客户端会被移出）
    await this.client.command(`channeldelete cid=${int(cid)} force=1`)
    return { cid: int(cid), deleted: true }
  }

  async editChannel(cid, patch) {
    const parts = [`cid=${int(cid)}`]
    if (typeof patch.name === 'string' && patch.name) parts.push(`channel_name=${escapeValue(patch.name)}`)
    if (typeof patch.topic === 'string') parts.push(`channel_topic=${escapeValue(patch.topic)}`)
    if (Number.isInteger(patch.maxClients)) parts.push(`channel_maxclients=${patch.maxClients}`)
    if (typeof patch.password === 'string') parts.push(`channel_password=${escapeValue(patch.password)}`)
    await this.client.command(`channeledit ${parts.join(' ')}`)
    return { cid: int(cid) }
  }

  /** 健康探测 */
  async ping() {
    try {
      const info = await this.serverInfoRaw()
      return {
        ok: true,
        serverName: info.virtualserver_name || '',
        port: int(info.virtualserver_port, 0),
      }
    } catch (err) {
      return { ok: false, error: err instanceof Ts3Error ? err.message : String(err?.message || err) }
    }
  }
}

let service = null

export function getTs3Service() {
  if (!service) service = new Ts3Service()
  return service
}

export default Ts3Service
export { Ts3Error }

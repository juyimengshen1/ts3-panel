<template>
  <div class="page server">
    <!-- 服务器状态条 -->
    <div v-if="server" class="status-bar">
      <div class="status-bar__name">{{ server.name }}</div>
      <StatusPill
        :status="server.status === 'online' ? 'online' : 'offline'"
        :label="server.status === 'online' ? '在线' : '离线'"
      />
      <span class="chip mono">端口 {{ server.port }}</span>
      <span class="chip">在线 {{ server.onlineClients ?? 0 }}/{{ server.maxClients ?? 0 }}</span>
      <span class="chip mono">{{ server.version }}</span>
      <span class="chip">已运行 {{ formatDuration(server.uptimeSeconds || 0) }}</span>
    </div>

    <div class="page-toolbar">
      <div class="toolbar-meta muted small">配置与操作</div>
      <button class="btn" :disabled="loading || booting" @click="loadAll(false)">
        <AppIcon name="refresh" :size="15" />
        <span>{{ loading ? '刷新中…' : '刷新' }}</span>
      </button>
    </div>

    <SkeletonBlock v-if="booting" :rows="8" height="420px" />

    <template v-else>
      <!-- 1. 基础设置 -->
      <PanelCard title="基础设置" subtitle="PATCH /api/server/settings" dense>
        <div class="form-grid">
          <FormField label="服务器名" required :error="errors.name">
            <input v-model="form.name" class="input" type="text" maxlength="64" placeholder="1–64 个字符" />
          </FormField>
          <FormField label="最大人数" required :error="errors.maxClients">
            <input v-model.number="form.maxClients" class="input" type="number" min="1" max="512" />
          </FormField>
        </div>
        <FormField label="欢迎语" :error="errors.welcome" :hint="`${(form.welcomeMessage || '').length}/512`">
          <textarea v-model="form.welcomeMessage" class="textarea" rows="3" maxlength="512" placeholder="用户进入服务器时展示（可留空）"></textarea>
        </FormField>
        <FormField label="服务器密码" :error="errors.password" :hint="`当前状态：${server && server.passwordProtected ? '已设置密码' : '未设置密码'}；留空表示不修改`">
          <input
            v-model="form.password"
            class="input"
            type="password"
            maxlength="64"
            :disabled="form.clearPassword"
            placeholder="留空 = 不修改"
            autocomplete="new-password"
          />
        </FormField>
        <div class="toggle-row">
          <ToggleSwitch v-model="form.clearPassword" :disabled="!(server && server.passwordProtected)" />
          <span class="small">清除密码（保存后服务器将不再需要密码）</span>
        </div>

        <div class="form-actions">
          <span v-if="dirty" class="dirty-hint">有未保存的更改</span>
          <span v-if="saveError" class="error-text">{{ saveError }}</span>
          <button class="btn btn--primary" :disabled="!dirty || hasErrors || saving" @click="saveSettings">
            <AppIcon name="check" :size="15" />
            <span>{{ saving ? '保存中…' : '保存设置' }}</span>
          </button>
        </div>
      </PanelCard>

      <!-- 2. 广播消息 -->
      <PanelCard title="广播消息" subtitle="POST /api/server/broadcast" dense>
        <FormField label="消息内容" required :hint="`${(bcast.message || '').length}/512`">
          <textarea v-model="bcast.message" class="textarea" rows="3" maxlength="512" placeholder="输入要发送的消息"></textarea>
        </FormField>
        <div class="form-grid">
          <FormField label="目标">
            <SelectField v-model="bcast.mode" :options="bcastModes" placeholder="选择目标" />
          </FormField>
          <FormField v-if="bcast.mode === 3" label="目标客户端" required>
            <SelectField v-model="bcast.targetClid" :options="clientOptions" placeholder="选择客户端" />
          </FormField>
        </div>
        <div class="form-actions">
          <button
            class="btn btn--primary"
            :disabled="broadcasting || !bcast.message.trim() || (bcast.mode === 3 && bcast.targetClid == null)"
            @click="sendBroadcast"
          >
            <AppIcon name="check" :size="15" />
            <span>{{ broadcasting ? '发送中…' : '发送广播' }}</span>
          </button>
        </div>
      </PanelCard>

      <!-- 3. 在线用户管理 -->
      <PanelCard title="在线用户管理" :subtitle="`共 ${userRows.length} 人`">
        <div class="table-wrap">
          <DataTable :columns="userColumns" :rows="userRows" row-key="clid" :loading="loading" empty-text="暂无人在线">
            <template #cell-nickname="{ row }">
              <span class="strong">{{ row.nickname }}</span>
              <StatusPill v-if="row.isQuery" status="info" label="Query" />
            </template>
            <template #cell-actions="{ row }">
              <div class="row-actions">
                <button class="btn btn--sm" @click="openMove(row)">
                  <AppIcon name="users" :size="13" />移动到频道
                </button>
                <button class="btn btn--sm btn--danger" @click="openKick(row)">
                  <AppIcon name="close" :size="13" />踢出
                </button>
                <button class="btn btn--sm btn--danger" @click="openBan(row)">
                  <AppIcon name="shield" :size="13" />封禁
                </button>
              </div>
            </template>
          </DataTable>
        </div>
      </PanelCard>

      <!-- 4. 频道管理 -->
      <PanelCard title="频道管理" :subtitle="`共 ${channels.length} 个频道`">
        <div class="channel-create">
          <FormField label="新建频道" :error="channelError">
            <input v-model="newChannel.name" class="input" type="text" maxlength="64" placeholder="频道名称（1–64 个字符）" @keyup.enter="createChannel" />
          </FormField>
          <FormField label="父频道">
            <SelectField v-model="newChannel.parentId" :options="parentOptions" placeholder="选择父频道" />
          </FormField>
          <button class="btn btn--primary channel-create__btn" :disabled="channelCreating || !channelNameOk" @click="createChannel">
            <AppIcon name="plus" :size="15" />
            <span>{{ channelCreating ? '创建中…' : '新建频道' }}</span>
          </button>
        </div>
        <div class="table-wrap">
          <DataTable :columns="channelColumns" :rows="channelRows" row-key="cid" :loading="loading" empty-text="暂无频道">
            <template #cell-actions="{ row }">
              <button class="btn btn--sm btn--danger" @click="openDeleteChannel(row)">
                <AppIcon name="trash" :size="13" />删除
              </button>
            </template>
          </DataTable>
        </div>
      </PanelCard>
    </template>

    <!-- 移动到频道 -->
    <ModalDialog
      v-model="moveDialog.visible"
      title="移动到频道"
      confirm-text="移动"
      width="420px"
      :loading="opLoading"
      @confirm="confirmMove"
    >
      <FormField label="目标频道">
        <SelectField v-model="moveDialog.channelId" :options="channelOptions" placeholder="选择频道" />
      </FormField>
      <p class="muted small">将把「{{ moveDialog.nickname }}」移动到所选频道。</p>
    </ModalDialog>

    <!-- 踢出 -->
    <ModalDialog
      v-model="kickDialog.visible"
      title="踢出用户"
      confirm-text="踢出"
      danger
      width="420px"
      :loading="opLoading"
      @confirm="confirmKick"
    >
      <FormField label="原因（可选）">
        <input v-model="kickDialog.reason" class="input" type="text" maxlength="200" placeholder="将展示给被踢出的用户" />
      </FormField>
      <p class="muted small">「{{ kickDialog.nickname }}」将被移出服务器。</p>
    </ModalDialog>

    <!-- 封禁 -->
    <ModalDialog
      v-model="banDialog.visible"
      title="封禁用户"
      confirm-text="封禁"
      danger
      width="420px"
      :loading="opLoading"
      @confirm="confirmBan"
    >
      <FormField label="封禁时长" required>
        <SelectField v-model="banDialog.durationSeconds" :options="banDurationOptions" placeholder="选择时长" />
      </FormField>
      <FormField label="原因（可选）">
        <input v-model="banDialog.reason" class="input" type="text" maxlength="200" placeholder="将记录到封禁列表" />
      </FormField>
      <p class="muted small">「{{ banDialog.nickname }}」将在封禁期间无法进入服务器。</p>
    </ModalDialog>

    <!-- 删除频道 -->
    <ConfirmDialog
      v-model="deleteDialog.visible"
      title="删除频道"
      :message="deleteDialog.message"
      confirm-text="删除"
      danger
      :loading="opLoading"
      @confirm="confirmDeleteChannel"
    />
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { useUiStore } from '../stores/ui.js'
import { api } from '../api/index.js'
import { formatDuration } from '../utils/format.js'
import { isPositiveInt, isValidPassword } from '../utils/validate.js'
import PanelCard from '../components/PanelCard.vue'
import DataTable from '../components/DataTable.vue'
import StatusPill from '../components/StatusPill.vue'
import FormField from '../components/FormField.vue'
import ToggleSwitch from '../components/ToggleSwitch.vue'
import SelectField from '../components/SelectField.vue'
import ModalDialog from '../components/ModalDialog.vue'
import ConfirmDialog from '../components/ConfirmDialog.vue'
import SkeletonBlock from '../components/SkeletonBlock.vue'
import AppIcon from '../components/AppIcon.vue'

const ui = useUiStore()

const server = ref(null)
const clients = ref([])
const channels = ref([])
const booting = ref(true)
const loading = ref(false)
const saving = ref(false)
const broadcasting = ref(false)
const channelCreating = ref(false)
const opLoading = ref(false)
const saveError = ref('')

// ---------- 基础设置 ----------
const form = reactive({ name: '', welcomeMessage: '', maxClients: 32, password: '', clearPassword: false })
const baseline = ref(null)

function applyServer(s) {
  if (!s) return
  server.value = { ...s }
  form.name = s.name ?? ''
  form.welcomeMessage = s.welcomeMessage ?? ''
  form.maxClients = s.maxClients ?? 32
  form.password = ''
  form.clearPassword = false
  baseline.value = {
    name: form.name,
    welcomeMessage: form.welcomeMessage,
    maxClients: Number(form.maxClients),
    clear: false,
  }
}

const dirty = computed(() => {
  if (!baseline.value) return false
  return (
    form.name !== baseline.value.name ||
    form.welcomeMessage !== baseline.value.welcomeMessage ||
    Number(form.maxClients) !== baseline.value.maxClients ||
    form.password !== '' ||
    form.clearPassword
  )
})

const errors = computed(() => {
  const e = { name: '', welcome: '', maxClients: '', password: '' }
  const nameLen = (form.name || '').length
  if (nameLen < 1 || nameLen > 64) e.name = '服务器名需为 1–64 个字符'
  if ((form.welcomeMessage || '').length > 512) e.welcome = '欢迎语不能超过 512 个字符'
  const mc = Number(form.maxClients)
  if (!isPositiveInt(mc) || mc < 1 || mc > 512) e.maxClients = '最大人数需为 1–512 的整数'
  if (form.password && !isValidPassword(form.password)) e.password = '密码不能超过 64 个字符'
  return e
})
const hasErrors = computed(() => Object.values(errors.value).some(Boolean))

async function saveSettings() {
  if (!dirty.value || hasErrors.value) return
  saving.value = true
  saveError.value = ''
  try {
    const payload = {}
    if (form.name !== baseline.value.name) payload.name = form.name
    if (form.welcomeMessage !== baseline.value.welcomeMessage) payload.welcomeMessage = form.welcomeMessage
    if (Number(form.maxClients) !== baseline.value.maxClients) payload.maxClients = Number(form.maxClients)
    if (form.clearPassword) payload.password = ''
    else if (form.password) payload.password = form.password
    const res = await api.server.updateSettings(payload)
    ui.toast('服务器设置已保存', 'success')
    if (res && res.server) applyServer(res.server)
    else await loadInfo()
  } catch (e) {
    saveError.value = (e && e.message) || '保存失败'
    ui.toast(saveError.value, 'error')
  } finally {
    saving.value = false
  }
}

async function loadInfo() {
  try {
    const res = await api.server.info()
    applyServer(res && res.server)
  } catch (e) {
    ui.toast((e && e.message) || '服务器信息加载失败', 'error')
  }
}

// ---------- 广播 ----------
const bcast = reactive({ message: '', mode: 2, targetClid: null })
const bcastModes = [
  { value: 2, label: '服务器全体' },
  { value: 1, label: '当前频道' },
  { value: 3, label: '指定客户端' },
]

const clientOptions = computed(() =>
  clients.value.map((c) => ({ value: c.clid, label: `${c.nickname}（clid=${c.clid}）` })),
)

async function sendBroadcast() {
  if (!bcast.message.trim()) return
  broadcasting.value = true
  try {
    const payload = { message: bcast.message.trim(), mode: Number(bcast.mode) }
    if (Number(bcast.mode) === 3 && bcast.targetClid != null) payload.targetClid = Number(bcast.targetClid)
    await api.server.broadcast(payload)
    ui.toast('广播已发送', 'success')
    bcast.message = ''
  } catch (e) {
    ui.toast((e && e.message) || '发送失败', 'error')
  } finally {
    broadcasting.value = false
  }
}

// ---------- 在线用户管理 ----------
const userColumns = [
  { key: 'nickname', label: '昵称' },
  { key: 'channelText', label: '频道' },
  { key: 'platformText', label: '平台', width: '110px' },
  { key: 'connectedText', label: '连接时长', width: '120px' },
  { key: 'actions', label: '操作', width: '320px', align: 'right' },
]
const userRows = computed(() =>
  clients.value.map((c) => ({
    ...c,
    channelText: c.channelName || '—',
    platformText: c.platform || '—',
    connectedText: formatDuration(Number(c.connectedSeconds) || 0),
  })),
)

const moveDialog = reactive({ visible: false, clid: null, nickname: '', channelId: null })
const kickDialog = reactive({ visible: false, clid: null, nickname: '', reason: '' })
const banDialog = reactive({ visible: false, clid: null, nickname: '', reason: '', durationSeconds: 3600 })

const banDurationOptions = [
  { value: 3600, label: '1 小时' },
  { value: 86400, label: '1 天' },
  { value: 604800, label: '7 天' },
  { value: 0, label: '永久' },
]

function openMove(row) {
  moveDialog.clid = row.clid
  moveDialog.nickname = row.nickname
  moveDialog.channelId = row.channelId != null ? row.channelId : null
  moveDialog.visible = true
}
function openKick(row) {
  kickDialog.clid = row.clid
  kickDialog.nickname = row.nickname
  kickDialog.reason = ''
  kickDialog.visible = true
}
function openBan(row) {
  banDialog.clid = row.clid
  banDialog.nickname = row.nickname
  banDialog.reason = ''
  banDialog.durationSeconds = 3600
  banDialog.visible = true
}

async function confirmMove() {
  if (moveDialog.clid == null || moveDialog.channelId == null) return
  opLoading.value = true
  try {
    await api.server.move(moveDialog.clid, { channelId: Number(moveDialog.channelId) })
    ui.toast(`已将 ${moveDialog.nickname} 移动到频道`, 'success')
    moveDialog.visible = false
    await refreshClients()
  } catch (e) {
    ui.toast((e && e.message) || '移动失败', 'error')
  } finally {
    opLoading.value = false
  }
}

async function confirmKick() {
  if (kickDialog.clid == null) return
  opLoading.value = true
  try {
    const payload = { kickFromChannel: false }
    if (kickDialog.reason.trim()) payload.reason = kickDialog.reason.trim()
    await api.server.kick(kickDialog.clid, payload)
    ui.toast(`已踢出 ${kickDialog.nickname}`, 'success')
    kickDialog.visible = false
    await refreshClients()
  } catch (e) {
    ui.toast((e && e.message) || '踢出失败', 'error')
  } finally {
    opLoading.value = false
  }
}

async function confirmBan() {
  if (banDialog.clid == null) return
  opLoading.value = true
  try {
    const payload = { durationSeconds: Number(banDialog.durationSeconds) }
    if (banDialog.reason.trim()) payload.reason = banDialog.reason.trim()
    await api.server.ban(banDialog.clid, payload)
    ui.toast(`已封禁 ${banDialog.nickname}`, 'success')
    banDialog.visible = false
    await refreshClients()
  } catch (e) {
    ui.toast((e && e.message) || '封禁失败', 'error')
  } finally {
    opLoading.value = false
  }
}

async function refreshClients() {
  try {
    const res = await api.server.clients()
    clients.value = (res && res.clients) || []
  } catch (e) {
    ui.toast((e && e.message) || '在线用户刷新失败', 'error')
  }
}

// ---------- 频道管理 ----------
const channelColumns = [
  { key: 'name', label: '频道' },
  { key: 'clientCount', label: '人数', width: '110px' },
  { key: 'actions', label: '操作', width: '110px', align: 'right' },
]
const channelRows = computed(() =>
  channels.value.map((c) => ({
    ...c,
    clientCount: `${c.clients ?? 0}${c.maxClients && c.maxClients > 0 ? ' / ' + c.maxClients : ''}`,
  })),
)
const channelOptions = computed(() => channels.value.map((c) => ({ value: c.cid, label: c.name })))
const parentOptions = computed(() => [{ value: 0, label: '顶级频道' }, ...channelOptions.value])

const newChannel = reactive({ name: '', parentId: 0 })
const channelError = computed(() => {
  const n = (newChannel.name || '').trim()
  if (!n) return ''
  if (n.length < 1 || n.length > 64) return '频道名需为 1–64 个字符'
  return ''
})
const channelNameOk = computed(() => {
  const n = (newChannel.name || '').trim()
  return n.length >= 1 && n.length <= 64
})

async function createChannel() {
  if (!channelNameOk.value) return
  channelCreating.value = true
  try {
    await api.server.createChannel({ name: newChannel.name.trim(), parentId: Number(newChannel.parentId) || 0 })
    ui.toast('频道已创建', 'success')
    newChannel.name = ''
    newChannel.parentId = 0
    await refreshChannels()
  } catch (e) {
    ui.toast((e && e.message) || '创建频道失败', 'error')
  } finally {
    channelCreating.value = false
  }
}

const deleteDialog = reactive({ visible: false, cid: null, name: '', message: '' })

function openDeleteChannel(row) {
  deleteDialog.cid = row.cid
  deleteDialog.name = row.name
  deleteDialog.message = `将强制删除频道「${row.name}」（force），频道内客户端会被移出，此操作不可撤销。确认删除？`
  deleteDialog.visible = true
}

async function confirmDeleteChannel() {
  if (deleteDialog.cid == null) return
  opLoading.value = true
  try {
    await api.server.deleteChannel(deleteDialog.cid, true)
    ui.toast(`已删除频道 ${deleteDialog.name}`, 'success')
    deleteDialog.visible = false
    await Promise.all([refreshChannels(), refreshClients()])
  } catch (e) {
    ui.toast((e && e.message) || '删除频道失败', 'error')
  } finally {
    opLoading.value = false
  }
}

async function refreshChannels() {
  try {
    const res = await api.server.channels()
    channels.value = (res && res.channels) || []
  } catch (e) {
    ui.toast((e && e.message) || '频道列表刷新失败', 'error')
  }
}

// ---------- 初始加载 ----------
async function loadAll(silent) {
  loading.value = true
  const [infoRes, clientsRes, channelsRes] = await Promise.allSettled([
    api.server.info(),
    api.server.clients(),
    api.server.channels(),
  ])
  let errMsg = ''
  if (infoRes.status === 'fulfilled') {
    applyServer(infoRes.value && infoRes.value.server)
  } else {
    errMsg = (infoRes.reason && infoRes.reason.message) || '服务器信息加载失败'
  }
  if (clientsRes.status === 'fulfilled') {
    clients.value = (clientsRes.value && clientsRes.value.clients) || []
  } else {
    errMsg = errMsg || (clientsRes.reason && clientsRes.reason.message) || '在线用户加载失败'
  }
  if (channelsRes.status === 'fulfilled') {
    channels.value = (channelsRes.value && channelsRes.value.channels) || []
  } else {
    errMsg = errMsg || (channelsRes.reason && channelsRes.reason.message) || '频道列表加载失败'
  }
  if (errMsg && !silent) ui.toast(errMsg, 'error')
  loading.value = false
  booting.value = false
}

onMounted(() => {
  loadAll(true)
})
</script>

<style scoped>
.page {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.status-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-surface);
}
.status-bar__name {
  font-size: 15px;
  font-weight: 600;
  color: var(--color-text);
}
.chip {
  display: inline-flex;
  align-items: center;
  height: 24px;
  padding: 0 10px;
  border-radius: var(--radius-pill);
  border: 1px solid var(--color-border);
  background: var(--color-surface-2);
  color: var(--color-text-soft);
  font-size: 12px;
}

.page-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}
.toolbar-meta {
  font-size: 12px;
}

.form-grid {
  display: grid;
  gap: var(--space-4);
  grid-template-columns: 1fr;
}
@media (min-width: 768px) {
  .form-grid {
    grid-template-columns: repeat(2, 1fr);
  }
}

.input,
.textarea {
  width: 100%;
  padding: 8px 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-surface-2);
  color: var(--color-text);
  font-size: 13px;
  font-family: inherit;
  transition: border-color var(--transition-fast), box-shadow var(--transition-fast);
}
.textarea {
  resize: vertical;
}
.input:focus,
.textarea:focus {
  outline: none;
  border-color: var(--color-primary);
  box-shadow: var(--focus-ring);
}
.input:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.toggle-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin-top: var(--space-2);
}

.form-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: var(--space-3);
  margin-top: var(--space-4);
  flex-wrap: wrap;
}
.dirty-hint {
  font-size: 12px;
  color: var(--color-warning);
}
.error-text {
  font-size: 12px;
  color: var(--color-danger);
  word-break: break-all;
}

.channel-create {
  display: grid;
  gap: var(--space-3);
  grid-template-columns: 1fr;
  align-items: end;
  margin-bottom: var(--space-4);
}
@media (min-width: 768px) {
  .channel-create {
    grid-template-columns: 2fr 2fr auto;
  }
}
.channel-create__btn {
  height: 36px;
}

.row-actions {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  justify-content: flex-end;
  flex-wrap: nowrap;
  white-space: nowrap;
}

.row-actions .btn {
  white-space: nowrap;
}

.muted {
  color: var(--color-text-muted);
}
.small {
  font-size: 12px;
}
.strong {
  font-weight: 600;
  color: var(--color-text);
}
.mono {
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
}

.btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-surface-2);
  color: var(--color-text);
  font-size: 13px;
  cursor: pointer;
  transition: background var(--transition-fast), border-color var(--transition-fast);
}
.btn--sm {
  height: 28px;
  padding: 0 10px;
  font-size: 12px;
}
.btn--primary {
  background: var(--color-primary);
  border-color: var(--color-primary);
  color: var(--color-primary-text);
}
.btn--danger {
  border-color: var(--color-danger);
  color: var(--color-danger);
  background: var(--color-danger-soft);
}
.btn:hover:not(:disabled) {
  background: var(--color-surface-3);
  border-color: var(--color-border-strong);
}
.btn--primary:hover:not(:disabled) {
  filter: brightness(1.08);
  background: var(--color-primary);
}
.btn--danger:hover:not(:disabled) {
  background: var(--color-danger);
  color: var(--color-text-inverse);
}
.btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.table-wrap {
  overflow-x: auto;
}
</style>

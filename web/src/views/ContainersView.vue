<template>
  <div class="page containers">
    <!-- 工具条 -->
    <div class="page-toolbar">
      <div class="toolbar-meta">
        <ToggleSwitch v-model="autoRefresh" />
        <span class="muted small">自动刷新（10 秒）</span>
      </div>
      <button class="btn" :disabled="loading" @click="handleRefresh">
        <AppIcon name="refresh" :size="15" />
        <span>{{ loading ? '刷新中…' : '刷新' }}</span>
      </button>
    </div>

    <div v-if="error" class="error-bar">
      <AppIcon name="warning" :size="16" />
      <span>{{ error }}</span>
      <button class="btn btn--sm" @click="handleRefresh">重试</button>
    </div>

    <!-- 骨架 -->
    <div v-if="booting" class="container-grid">
      <SkeletonBlock v-for="i in 3" :key="i" :rows="6" height="260px" />
    </div>

    <!-- 空态 -->
    <EmptyState
      v-else-if="!containers.length"
      icon="box"
      title="暂无容器"
      description="Docker 中没有可显示的容器"
    />

    <!-- 容器卡片 -->
    <div v-else class="container-grid">
      <PanelCard v-for="c in containers" :key="c.id || c.name" :title="c.name" dense>
        <template #actions>
          <StatusPill
            :status="c.state === 'running' ? 'running' : 'stopped'"
            :label="c.state === 'running' ? '运行中' : '已停止'"
          />
        </template>

        <div class="muted small mono">{{ c.image }}</div>
        <div class="kv">
          <div class="kv__row"><span>状态</span><span>{{ c.status || '—' }}</span></div>
          <div class="kv__row"><span>运行时长</span><span>{{ formatDuration(c.uptimeSeconds || 0) }}</span></div>
          <div class="kv__row"><span>重启次数</span><span>{{ c.restartCount ?? 0 }}</span></div>
        </div>

        <div class="pills">
          <span v-for="(p, i) in c.ports || []" :key="i" class="pill mono">
            {{ p.host }}{{ p.host !== p.container ? ':' + p.container : '' }}/{{ p.protocol }}
          </span>
          <span v-if="!(c.ports || []).length" class="muted small">无端口映射</span>
        </div>

        <div class="meter">
          <div class="meter__head"><span>CPU</span><span class="mono">{{ formatPercent(c.cpuPercent || 0) }}</span></div>
          <div class="meter__track"><div class="meter__fill" :class="'meter__fill--' + meterLevel(c.cpuPercent || 0)" :style="meterStyle(c.cpuPercent || 0)"></div></div>
        </div>
        <div class="meter">
          <div class="meter__head">
            <span>内存</span>
            <span class="mono">{{ formatBytes(c.memUsageBytes || 0) }} / {{ formatBytes(c.memLimitBytes || 0) }}</span>
          </div>
          <div class="meter__track"><div class="meter__fill" :class="'meter__fill--' + meterLevel(c.memPercent || 0)" :style="meterStyle(c.memPercent || 0)"></div></div>
        </div>
        <div class="net-row">
          <span class="muted small">网络</span>
          <span class="mono small">↓ {{ formatBytes(c.netRxBytes || 0) }} · ↑ {{ formatBytes(c.netTxBytes || 0) }}</span>
        </div>

        <template #footer>
          <div v-if="canControl(c)" class="card-actions">
            <button
              class="btn btn--sm"
              :disabled="isBusy(c) || c.state === 'running'"
              @click="askAction(c, 'start')"
            >
              <AppIcon name="play" :size="14" />
              <span>{{ busyOf(c, 'start') ? '启动中…' : '启动' }}</span>
            </button>
            <button
              class="btn btn--sm btn--danger"
              :disabled="isBusy(c) || c.state !== 'running'"
              @click="askAction(c, 'stop')"
            >
              <AppIcon name="stop" :size="14" />
              <span>{{ busyOf(c, 'stop') ? '停止中…' : '停止' }}</span>
            </button>
            <button
              class="btn btn--sm btn--danger"
              :disabled="isBusy(c) || c.state !== 'running'"
              @click="askAction(c, 'restart')"
            >
              <AppIcon name="restart" :size="14" />
              <span>{{ busyOf(c, 'restart') ? '重启中…' : '重启' }}</span>
            </button>
          </div>
          <div v-else class="card-actions">
            <span class="readonly-tag">只读</span>
            <span class="muted small">非受管容器，不支持远程操作</span>
          </div>
        </template>
      </PanelCard>
    </div>

    <!-- 危险操作二次确认 -->
    <ConfirmDialog
      v-model="confirmVisible"
      :title="confirmAction === 'restart' ? '确认重启容器' : '确认停止容器'"
      :message="confirmMessage"
      :confirm-text="confirmAction === 'restart' ? '重启' : '停止'"
      danger
      :loading="isBusy(confirmTarget)"
      @confirm="confirmExecute"
    />
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useUiStore } from '../stores/ui.js'
import { api } from '../api/index.js'
import { formatBytes, formatDuration, formatPercent } from '../utils/format.js'
import { usePolling } from '../composables/usePolling.js'
import PanelCard from '../components/PanelCard.vue'
import StatusPill from '../components/StatusPill.vue'
import AppIcon from '../components/AppIcon.vue'
import ToggleSwitch from '../components/ToggleSwitch.vue'
import ConfirmDialog from '../components/ConfirmDialog.vue'
import EmptyState from '../components/EmptyState.vue'
import SkeletonBlock from '../components/SkeletonBlock.vue'

const ui = useUiStore()

// 是否允许操作由后端返回的 managed 标记决定（后端按 TS3_ALLOWED_CONTAINERS 白名单计算）
const ACTION_LABEL = { start: '启动', stop: '停止', restart: '重启' }

const containers = ref([])
const booting = ref(true)
const loading = ref(false)
const error = ref('')
const autoRefresh = ref(true)
const busy = ref({ name: '', action: '' })

const confirmVisible = ref(false)
const confirmTarget = ref(null)
const confirmAction = ref('')

const confirmMessage = computed(() => {
  const name = confirmTarget.value ? confirmTarget.value.name : ''
  if (confirmAction.value === 'restart') {
    return `重启会踢掉当前在线用户，服务会短暂中断。确认重启 ${name}？`
  }
  return `停止容器会断开所有在线用户并停止服务，期间面板无法连接该容器。确认停止 ${name}？`
})

function canControl(c) {
  return !!(c && c.managed)
}
function isBusy(c) {
  return !!(c && busy.value.name === c.name && busy.value.action)
}
function busyOf(c, action) {
  return !!(c && busy.value.name === c.name && busy.value.action === action)
}

async function load(silent) {
  loading.value = true
  try {
    const res = await api.containers.list()
    containers.value = (res && res.containers) || []
    error.value = ''
  } catch (e) {
    error.value = (e && e.message) || '容器列表加载失败'
    if (!silent) ui.toast(error.value, 'error')
  } finally {
    loading.value = false
    booting.value = false
  }
}

function handleRefresh() {
  return load(false)
}

function askAction(c, action) {
  if (!canControl(c) || isBusy(c)) return
  if (action === 'start') {
    executeAction(c, action)
    return
  }
  confirmTarget.value = c
  confirmAction.value = action
  confirmVisible.value = true
}

function confirmExecute() {
  if (confirmTarget.value) executeAction(confirmTarget.value, confirmAction.value)
}

async function executeAction(c, action) {
  busy.value = { name: c.name, action }
  try {
    await api.containers.action(c.name, action)
    ui.toast(`已${ACTION_LABEL[action]} ${c.name}`, 'success')
    await load(true)
  } catch (e) {
    ui.toast((e && e.message) || '操作失败', 'error')
  } finally {
    busy.value = { name: '', action: '' }
    confirmVisible.value = false
    confirmTarget.value = null
    confirmAction.value = ''
  }
}

// 进度条
function meterLevel(pct) {
  const p = Number(pct) || 0
  if (p >= 85) return 'danger'
  if (p >= 70) return 'warn'
  return 'success'
}
function meterStyle(pct) {
  const p = Math.min(100, Math.max(0, Number(pct) || 0))
  return { width: p + '%' }
}

const poll = usePolling(() => load(true), 10000, { immediate: false })
watch(autoRefresh, (v) => {
  if (v) poll.start()
  else poll.stop()
})

onMounted(async () => {
  await load(true)
  if (autoRefresh.value) poll.start()
})
onUnmounted(() => {
  poll.stop()
})
</script>

<style scoped>
.page {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.page-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}
.toolbar-meta {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.error-bar {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--color-danger);
  border-radius: var(--radius-md);
  background: var(--color-danger-soft);
  color: var(--color-text);
  font-size: 13px;
}

.container-grid {
  display: grid;
  gap: var(--space-4);
  grid-template-columns: 1fr;
}
@media (min-width: 768px) {
  .container-grid {
    grid-template-columns: repeat(2, 1fr);
  }
}
@media (min-width: 1280px) {
  .container-grid {
    grid-template-columns: repeat(3, 1fr);
  }
}

.muted {
  color: var(--color-text-muted);
}
.small {
  font-size: 12px;
}
.mono {
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
}

.kv {
  margin-top: var(--space-3);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.kv__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  font-size: 13px;
}
.kv__row > span:first-child {
  color: var(--color-text-soft);
}
.kv__row > span:last-child {
  color: var(--color-text);
  text-align: right;
  word-break: break-all;
}

.pills {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: var(--space-3);
}
.pill {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 10px;
  border-radius: var(--radius-pill);
  border: 1px solid var(--color-border);
  background: var(--color-surface-2);
  color: var(--color-text-soft);
  font-size: 12px;
}

.meter {
  margin-top: var(--space-3);
}
.meter__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  font-size: 12px;
  color: var(--color-text-soft);
  margin-bottom: 6px;
}
.meter__track {
  height: 8px;
  border-radius: var(--radius-pill);
  background: var(--color-surface-3);
  overflow: hidden;
}
.meter__fill {
  height: 100%;
  border-radius: var(--radius-pill);
  background: var(--color-success);
  transition: width var(--transition-base);
}
.meter__fill--warn {
  background: var(--color-warning);
}
.meter__fill--danger {
  background: var(--color-danger);
}

.net-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  margin-top: var(--space-3);
}

.card-actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.readonly-tag {
  display: inline-flex;
  align-items: center;
  height: 24px;
  padding: 0 10px;
  border-radius: var(--radius-pill);
  border: 1px solid var(--color-border);
  background: var(--color-surface-3);
  color: var(--color-text-muted);
  font-size: 12px;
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
  height: 30px;
  padding: 0 10px;
  font-size: 12px;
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
.btn--danger:hover:not(:disabled) {
  background: var(--color-danger);
  color: var(--color-text-inverse);
}
.btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
</style>

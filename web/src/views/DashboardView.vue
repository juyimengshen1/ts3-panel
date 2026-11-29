<template>
  <div class="page dashboard">
    <!-- 告警条 -->
    <div v-if="warnings.length" class="warn-banner">
      <AppIcon name="warning" :size="18" />
      <div class="warn-banner__text">
        <strong>数据采集告警：</strong>
        <span v-for="(w, i) in warnings" :key="i">{{ w }}<template v-if="i < warnings.length - 1">；</template></span>
      </div>
    </div>

    <!-- 工具条 -->
    <div class="page-toolbar">
      <div class="toolbar-meta muted">
        <span v-if="store.lastUpdated">更新于 {{ relativeTime(store.lastUpdated) }}</span>
        <span v-else>尚未获取数据</span>
      </div>
      <button class="btn" :disabled="store.loading" @click="handleRefresh">
        <AppIcon name="refresh" :size="15" />
        <span>{{ store.loading ? '刷新中…' : '刷新' }}</span>
      </button>
    </div>

    <!-- 概览 StatCard -->
    <div class="stat-grid">
      <StatCard label="在线人数" :value="onlineText" :hint="`查询客户端 ${server ? server.queryClients ?? 0 : 0}`" icon="users" accent="primary" :loading="booting">
        <template #footer>
          <Sparkline :points="sparkOnline" :color="sparkColors.primary" :height="32" filled />
        </template>
      </StatCard>
      <StatCard label="频道数" :value="channelsText" hint="当前频道总数" icon="box" accent="info" :loading="booting">
        <template #footer>
          <Sparkline :points="sparkChannels" :color="sparkColors.info" :height="32" filled />
        </template>
      </StatCard>
      <StatCard label="CPU" :value="cpuText" :hint="cpuHint" icon="activity" :accent="cpuAccent" :loading="booting">
        <template #footer>
          <Sparkline :points="sparkCpu" :color="sparkColors.success" :height="32" filled />
        </template>
      </StatCard>
      <StatCard label="内存" :value="memText" :hint="memHint" icon="server" :accent="memAccent" :loading="booting">
        <template #footer>
          <Sparkline :points="sparkMem" :color="sparkColors.warn" :height="32" filled />
        </template>
      </StatCard>
    </div>

    <!-- 图表 -->
    <div class="chart-grid">
      <PanelCard title="过去一小时在线人数" subtitle="每 10 秒采样" dense>
        <SkeletonBlock v-if="booting" :rows="4" height="200px" />
        <LineChart v-else :series="onlineSeries" :height="240" :area="true" :y-formatter="yInt" />
      </PanelCard>
      <PanelCard title="资源占用" subtitle="CPU / 内存 %" dense>
        <SkeletonBlock v-if="booting" :rows="4" height="200px" />
        <LineChart v-else :series="resourceSeries" :height="240" :y-formatter="yPercent" />
      </PanelCard>
    </div>

    <!-- 容器 / 主机 -->
    <div class="info-grid">
      <PanelCard title="容器概览" subtitle="Docker" dense>
        <SkeletonBlock v-if="booting" :rows="5" />
        <template v-else-if="container">
          <div class="row-between">
            <div class="strong mono">{{ container.name }}</div>
            <StatusPill
              :status="container.state === 'running' ? 'running' : 'stopped'"
              :label="container.state === 'running' ? '运行中' : '已停止'"
            />
          </div>
          <div class="muted small">{{ container.image }}</div>
          <div class="kv">
            <div class="kv__row"><span>状态</span><span>{{ container.status || '—' }}</span></div>
            <div class="kv__row"><span>运行时长</span><span>{{ formatDuration(container.uptimeSeconds || 0) }}</span></div>
            <div class="kv__row"><span>重启次数</span><span>{{ container.restartCount ?? 0 }}</span></div>
          </div>
          <div class="meter">
            <div class="meter__head"><span>容器 CPU</span><span class="mono">{{ formatPercent(container.cpuPercent || 0) }}</span></div>
            <div class="meter__track"><div class="meter__fill" :class="'meter__fill--' + meterLevel(container.cpuPercent || 0)" :style="meterStyle(container.cpuPercent || 0)"></div></div>
          </div>
          <div class="meter">
            <div class="meter__head">
              <span>容器内存</span>
              <span class="mono">{{ formatBytes(container.memUsageBytes || 0) }} / {{ formatBytes(container.memLimitBytes || 0) }}</span>
            </div>
            <div class="meter__track"><div class="meter__fill" :class="'meter__fill--' + meterLevel(container.memPercent || 0)" :style="meterStyle(container.memPercent || 0)"></div></div>
          </div>
        </template>
        <EmptyState v-else icon="box" title="容器信息不可用" description="Docker 采集失败或不可用" />
      </PanelCard>

      <PanelCard title="主机信息" subtitle="Host" dense>
        <SkeletonBlock v-if="booting" :rows="5" />
        <template v-else-if="host">
          <div class="row-between">
            <div class="strong mono">{{ host.hostname }}</div>
            <span class="muted small">{{ host.platform || '' }}</span>
          </div>
          <div class="kv">
            <div class="kv__row"><span>运行时长</span><span>{{ formatDuration(host.uptimeSeconds || 0) }}</span></div>
            <div class="kv__row"><span>负载</span><span class="mono">{{ loadText }}</span></div>
            <div class="kv__row"><span>CPU 核数</span><span>{{ host.cpuCount ?? '—' }}</span></div>
          </div>
          <div class="meter">
            <div class="meter__head">
              <span>内存</span>
              <span class="mono">{{ formatBytes(host.memUsed || 0) }} / {{ formatBytes(host.memTotal || 0) }}</span>
            </div>
            <div class="meter__track"><div class="meter__fill" :class="'meter__fill--' + meterLevel(host.memPercent || 0)" :style="meterStyle(host.memPercent || 0)"></div></div>
          </div>
          <div class="meter">
            <div class="meter__head">
              <span>磁盘</span>
              <span class="mono">{{ formatBytes(host.diskUsed || 0) }} / {{ formatBytes(host.diskTotal || 0) }}</span>
            </div>
            <div class="meter__track"><div class="meter__fill" :class="'meter__fill--' + meterLevel(host.diskPercent || 0)" :style="meterStyle(host.diskPercent || 0)"></div></div>
          </div>
        </template>
        <EmptyState v-else icon="server" title="主机信息不可用" description="主机指标采集失败" />
      </PanelCard>
    </div>

    <!-- 在线客户端 -->
    <PanelCard title="在线客户端" :subtitle="`共 ${clientRows.length} 个连接`">
      <div class="table-wrap">
        <DataTable
          :columns="clientColumns"
          :rows="clientRows"
          row-key="clid"
          :loading="booting"
          empty-text="暂无人在线"
        >
          <template #cell-nickname="{ row }">
            <span class="strong">{{ row.nickname }}</span>
            <StatusPill v-if="row.isQuery" status="info" label="Query" />
          </template>
        </DataTable>
      </div>
    </PanelCard>
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted } from 'vue'
import { useOverviewStore } from '../stores/overview.js'
import { useUiStore } from '../stores/ui.js'
import { formatBytes, formatDuration, formatPercent, relativeTime } from '../utils/format.js'
import StatCard from '../components/StatCard.vue'
import PanelCard from '../components/PanelCard.vue'
import DataTable from '../components/DataTable.vue'
import StatusPill from '../components/StatusPill.vue'
import EmptyState from '../components/EmptyState.vue'
import SkeletonBlock from '../components/SkeletonBlock.vue'
import Sparkline from '../components/Sparkline.vue'
import AppIcon from '../components/AppIcon.vue'
import LineChart from '../components/charts/LineChart.vue'

const store = useOverviewStore()
const ui = useUiStore()

const data = computed(() => store.data)
const server = computed(() => (data.value && data.value.server) || null)
const container = computed(() => (data.value && data.value.container) || null)
const host = computed(() => (data.value && data.value.host) || null)
const warnings = computed(() => (data.value && data.value.warnings) || [])
const history = computed(() => store.history || (data.value && data.value.history) || [])
const booting = computed(() => store.loading && !data.value)

function cssVar(name, fallback) {
  if (typeof document === 'undefined') return fallback
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name)
  return (raw || '').trim() || fallback
}

// 主题切换时重算（依赖 ui.theme）
const sparkColors = computed(() => {
  void ui.theme
  return {
    primary: cssVar('--color-primary', '#4f8cff'),
    info: cssVar('--color-info', '#06b6d4'),
    success: cssVar('--color-success', '#22c55e'),
    warn: cssVar('--color-warning', '#f59e0b'),
    danger: cssVar('--color-danger', '#ef4444'),
  }
})

// ---- StatCard 文案 ----
const onlineText = computed(() => (server.value ? `${server.value.onlineClients ?? 0}/${server.value.maxClients ?? 0}` : '—'))
const channelsText = computed(() => (server.value ? String(server.value.channels ?? 0) : '—'))
const cpuText = computed(() => (host.value ? formatPercent(host.value.cpuPercent || 0) : '—'))
const memText = computed(() => (host.value ? formatPercent(host.value.memPercent || 0) : '—'))
const cpuHint = computed(() => (host.value ? `${host.value.cpuCount ?? '—'} 核 · 负载 ${loadText.value}` : '等待数据'))
const memHint = computed(() => (host.value ? `${formatBytes(host.value.memUsed || 0)} / ${formatBytes(host.value.memTotal || 0)}` : '等待数据'))
const loadText = computed(() => {
  const la = host.value && host.value.loadavg
  return Array.isArray(la) ? la.map((v) => Number(v).toFixed(2)).join(' / ') : '—'
})
const cpuAccent = computed(() => ((host.value && (host.value.cpuPercent || 0) >= 70) ? 'warn' : 'success'))
const memAccent = computed(() => ((host.value && (host.value.memPercent || 0) >= 80) ? 'danger' : 'warn'))

// ---- Sparkline 数据 ----
const sparkOnline = computed(() => history.value.map((h) => Number(h.online) || 0))
const sparkChannels = computed(() => history.value.map((h) => Number(h.channels ?? (server.value ? server.value.channels : 0)) || 0))
const sparkCpu = computed(() => history.value.map((h) => Number(h.cpu) || 0))
const sparkMem = computed(() => history.value.map((h) => Number(h.mem) || 0))

// ---- 图表数据 ----
const onlineSeries = computed(() => [
  {
    name: '在线人数',
    data: history.value.map((h) => [Number(h.t), Number(h.online) || 0]),
  },
])
const resourceSeries = computed(() => [
  { name: 'CPU', data: history.value.map((h) => [Number(h.t), Number(h.cpu) || 0]) },
  { name: '内存', data: history.value.map((h) => [Number(h.t), Number(h.mem) || 0]) },
])
const yInt = (v) => String(Math.round(Number(v) || 0))
const yPercent = (v) => `${Math.round(Number(v) || 0)}%`

// ---- 在线客户端表 ----
const clientColumns = [
  { key: 'nickname', label: '昵称' },
  { key: 'channelText', label: '频道' },
  { key: 'platformText', label: '平台', width: '110px' },
  { key: 'connectedText', label: '连接时长', width: '120px' },
  { key: 'idleText', label: '空闲', width: '110px' },
]
const clientRows = computed(() =>
  ((data.value && data.value.clients) || []).map((c) => ({
    ...c,
    channelText: c.channelName || '—',
    platformText: c.platform || '—',
    connectedText: formatDuration(Number(c.connectedSeconds) || 0),
    idleText: formatDuration(Number(c.idleSeconds) || 0),
  })),
)

// ---- 进度条 ----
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

async function handleRefresh() {
  try {
    await store.refresh()
  } catch (e) {
    ui.toast((e && e.message) || '刷新失败', 'error')
  }
}

onMounted(() => {
  store.startPolling(10000)
})
onUnmounted(() => {
  store.stopPolling()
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
  justify-content: flex-end;
  gap: var(--space-3);
}
.toolbar-meta {
  font-size: 12px;
}

.warn-banner {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--color-warning);
  border-radius: var(--radius-md);
  background: var(--color-warning-soft);
  color: var(--color-text);
  font-size: 13px;
}
.warn-banner__text {
  line-height: 1.6;
}

.stat-grid {
  display: grid;
  gap: var(--space-4);
  grid-template-columns: 1fr;
}
.chart-grid {
  display: grid;
  gap: var(--space-4);
  grid-template-columns: 1fr;
}
.info-grid {
  display: grid;
  gap: var(--space-4);
  grid-template-columns: 1fr;
}
@media (min-width: 768px) {
  .stat-grid {
    grid-template-columns: repeat(2, 1fr);
  }
  .info-grid {
    grid-template-columns: repeat(2, 1fr);
  }
}
@media (min-width: 1280px) {
  .stat-grid {
    grid-template-columns: repeat(4, 1fr);
  }
  .chart-grid {
    grid-template-columns: repeat(2, 1fr);
  }
}

.row-between {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}
.strong {
  font-weight: 600;
  color: var(--color-text);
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
.btn:hover:not(:disabled) {
  background: var(--color-surface-3);
  border-color: var(--color-border-strong);
}
.btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.table-wrap {
  overflow-x: auto;
}
</style>

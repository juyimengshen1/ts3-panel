<template>
  <div class="page logs">
    <div class="page-toolbar">
      <div class="toolbar-meta muted small">审计日志</div>
      <div class="export-btns">
        <a class="btn btn--sm" :href="exportUrl('json')" download>
          <AppIcon name="download" :size="13" />JSON
        </a>
        <a class="btn btn--sm" :href="exportUrl('csv')" download>
          <AppIcon name="download" :size="13" />CSV
        </a>
      </div>
    </div>

    <!-- 工具条 -->
    <PanelCard dense>
      <div class="logs-toolbar">
        <div class="search-box">
          <AppIcon name="search" :size="14" />
          <input
            v-model="filters.q"
            class="input"
            type="search"
            placeholder="搜索日志（回车触发）"
            @keyup.enter="scheduleReload(true)"
          />
        </div>
        <SelectField
          v-model="filters.action"
          :options="actionOptions"
          placeholder="全部动作"
          @update:modelValue="scheduleReload(true)"
        />
        <SelectField
          v-model="filters.level"
          :options="levelOptions"
          placeholder="全部级别"
          @update:modelValue="scheduleReload(true)"
        />
        <div class="time-range">
          <input v-model="filters.from" class="input" type="datetime-local" @change="scheduleReload(true)" />
          <span class="muted small">至</span>
          <input v-model="filters.to" class="input" type="datetime-local" @change="scheduleReload(true)" />
        </div>
        <div class="quick-btns">
          <button class="btn btn--sm" @click="quickRange('today')">今日</button>
          <button class="btn btn--sm" @click="quickRange('7d')">近 7 天</button>
          <button class="btn btn--sm" @click="quickRange('all')">全部</button>
        </div>
      </div>
    </PanelCard>

    <div v-if="errorText && !loading" class="error-bar">
      <AppIcon name="warning" :size="15" />
      <span>{{ errorText }}</span>
      <button class="btn btn--sm" @click="load()">重试</button>
    </div>

    <SkeletonBlock v-if="booting" :rows="8" height="420px" />

    <PanelCard v-else>
      <div class="table-wrap">
        <DataTable
          :columns="columns"
          :rows="rows"
          row-key="id"
          :loading="loading"
          empty-text="暂无日志"
          @row-click="onRowClick"
        >
          <template #cell-result="{ row }">
            <StatusPill
              :status="row.result === 'fail' ? 'danger' : 'success'"
              :label="row.result === 'fail' ? '失败' : '成功'"
            />
          </template>
          <template #cell-detailText="{ row }">
            <button class="detail-link" type="button" @click="openDetail(row)">{{ row.detailText }}</button>
          </template>
        </DataTable>
      </div>

      <!-- 分页 -->
      <div class="pager">
        <span class="muted small">共 {{ total }} 条</span>
        <div class="pager__size">
          <span class="muted small">每页</span>
          <SelectField v-model="pageSize" :options="pageSizeOptions" @update:modelValue="onPageSizeChange" />
        </div>
        <button class="btn btn--sm" :disabled="page <= 1 || loading" @click="goPage(page - 1)">
          <AppIcon name="chevron-left" :size="13" />上一页
        </button>
        <template v-for="it in pageItems" :key="it.key">
          <span v-if="it.type === 'gap'" class="pager__gap">…</span>
          <button
            v-else
            class="btn btn--sm pager__num"
            :class="{ 'pager__num--active': it.n === page }"
            :disabled="loading"
            @click="goPage(it.n)"
          >
            {{ it.n }}
          </button>
        </template>
        <button class="btn btn--sm" :disabled="page >= pages || loading" @click="goPage(page + 1)">
          下一页<AppIcon name="chevron-right" :size="13" />
        </button>
      </div>
    </PanelCard>

    <!-- 日志详情（文本插值展示，禁止 v-html） -->
    <ModalDialog v-model="detailDialog.visible" title="日志详情" width="560px">
      <template v-if="detailDialog.row">
        <div class="detail-grid">
          <div class="detail-item">
            <span class="detail-label">时间</span>
            <span class="mono">{{ formatDateTime(detailDialog.row.ts) }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">操作人</span>
            <span>{{ detailDialog.row.username || '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">动作</span>
            <span>{{ ACTION_LABELS[detailDialog.row.action] || detailDialog.row.action || '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">目标</span>
            <span class="wrap">{{ detailDialog.row.target || '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">结果</span>
            <StatusPill
              :status="detailDialog.row.result === 'fail' ? 'danger' : 'success'"
              :label="detailDialog.row.result === 'fail' ? '失败' : '成功'"
            />
          </div>
          <div class="detail-item">
            <span class="detail-label">级别</span>
            <span>{{ LEVEL_LABELS[detailDialog.row.level] || detailDialog.row.level || '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">IP</span>
            <span class="mono">{{ detailDialog.row.ip || '—' }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">User-Agent</span>
            <span class="wrap">{{ detailDialog.row.userAgent || '（无）' }}</span>
          </div>
        </div>
        <div class="detail-block">
          <div class="detail-label">详情</div>
          <pre class="detail-pre">{{ detailDialog.row.detail || '（无）' }}</pre>
        </div>
      </template>
      <template #footer>
        <button class="btn" @click="detailDialog.visible = false">关闭</button>
      </template>
    </ModalDialog>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { useUiStore } from '../stores/ui.js'
import { api } from '../api/index.js'
import { formatDateTime } from '../utils/format.js'
import PanelCard from '../components/PanelCard.vue'
import DataTable from '../components/DataTable.vue'
import StatusPill from '../components/StatusPill.vue'
import SelectField from '../components/SelectField.vue'
import ModalDialog from '../components/ModalDialog.vue'
import SkeletonBlock from '../components/SkeletonBlock.vue'
import AppIcon from '../components/AppIcon.vue'

const ui = useUiStore()

const ACTION_LABELS = {
  'auth.login': '登录',
  'auth.login_failed': '登录失败',
  'auth.logout': '注销',
  'auth.me_failed': '身份校验失败',
  'server.settings.update': '修改服务器设置',
  'server.broadcast': '发送广播',
  'client.kick': '踢出用户',
  'client.ban': '封禁用户',
  'client.move': '移动用户',
  'channel.create': '创建频道',
  'channel.delete': '删除频道',
  'channel.update': '修改频道',
  'container.start': '启动容器',
  'container.stop': '停止容器',
  'container.restart': '重启容器',
  'logs.export': '导出日志',
}
const LEVEL_LABELS = { info: '信息', warn: '警告', error: '错误' }

const actionOptions = Object.entries(ACTION_LABELS).map(([value, label]) => ({ value, label }))
const levelOptions = [
  { value: 'info', label: '信息' },
  { value: 'warn', label: '警告' },
  { value: 'error', label: '错误' },
]
const pageSizeOptions = [10, 20, 50, 100].map((n) => ({ value: n, label: `${n} 条/页` }))

const columns = [
  { key: 'tsText', label: '时间', width: '160px', mono: true },
  { key: 'usernameText', label: '操作人', width: '110px' },
  { key: 'actionText', label: '动作', width: '130px' },
  { key: 'targetText', label: '目标', width: '150px' },
  { key: 'result', label: '结果', width: '90px' },
  { key: 'detailText', label: '详情', width: '220px' },
  { key: 'ip', label: 'IP', width: '130px', mono: true },
]

const items = ref([])
const total = ref(0)
const page = ref(1)
const pages = ref(1)
const pageSize = ref(20)
const loading = ref(false)
const booting = ref(true)
const errorText = ref('')

const filters = reactive({ q: '', action: '', level: '', from: '', to: '' })

function truncate(s, n) {
  const str = s == null ? '' : String(s)
  return str.length > n ? str.slice(0, n) + '…' : str
}

const rows = computed(() =>
  items.value.map((r) => ({
    ...r,
    tsText: formatDateTime(r.ts),
    usernameText: r.username || '—',
    actionText: ACTION_LABELS[r.action] || r.action || '—',
    targetText: r.target ? truncate(r.target, 24) : '—',
    detailText: r.detail ? truncate(r.detail, 40) : '（无）',
  })),
)

function buildFilterParams() {
  const p = {}
  if (filters.q) p.q = filters.q
  if (filters.action) p.action = filters.action
  if (filters.level) p.level = filters.level
  if (filters.from) {
    const t = new Date(filters.from).getTime()
    if (!Number.isNaN(t)) p.from = t
  }
  if (filters.to) {
    const t = new Date(filters.to).getTime()
    if (!Number.isNaN(t)) p.to = t
  }
  return p
}

function buildParams() {
  return { ...buildFilterParams(), page: page.value, pageSize: pageSize.value }
}

function exportUrl(format) {
  try {
    return api.logs.exportUrl({ ...buildFilterParams(), format })
  } catch {
    return '#'
  }
}

// ---------- 加载 ----------
async function load() {
  loading.value = true
  errorText.value = ''
  try {
    const res = await api.logs.list(buildParams())
    items.value = (res && res.items) || []
    total.value = (res && res.total) || 0
    pages.value = (res && res.pages) || 1
    if (res && res.page) page.value = res.page
  } catch (e) {
    errorText.value = (e && e.message) || '日志加载失败'
    ui.toast(errorText.value, 'error')
  } finally {
    loading.value = false
    booting.value = false
  }
}

let reloadTimer = null
function scheduleReload(resetPage) {
  if (reloadTimer) clearTimeout(reloadTimer)
  reloadTimer = setTimeout(() => {
    if (resetPage) page.value = 1
    load()
  }, 300)
}

function goPage(n) {
  if (n < 1 || n > pages.value || n === page.value) return
  page.value = n
  load()
}

function onPageSizeChange() {
  page.value = 1
  load()
}

function quickRange(kind) {
  const now = Date.now()
  if (kind === 'today') {
    const d = new Date()
    d.setHours(0, 0, 0, 0)
    filters.from = toLocalInput(d.getTime())
    filters.to = toLocalInput(now)
  } else if (kind === '7d') {
    filters.from = toLocalInput(now - 7 * 24 * 60 * 60 * 1000)
    filters.to = toLocalInput(now)
  } else {
    filters.from = ''
    filters.to = ''
  }
  scheduleReload(true)
}

function toLocalInput(ts) {
  const d = new Date(ts)
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

// ---------- 分页页码窗口 ----------
const pageItems = computed(() => {
  const total_pages = pages.value
  const cur = page.value
  if (total_pages <= 7) {
    return Array.from({ length: total_pages }, (_, i) => ({ type: 'page', n: i + 1, key: i + 1 }))
  }
  const nums = new Set([1, total_pages, cur - 1, cur, cur + 1])
  if (cur <= 3) [2, 3, 4].forEach((n) => nums.add(n))
  if (cur >= total_pages - 2) [total_pages - 3, total_pages - 2, total_pages - 1].forEach((n) => nums.add(n))
  const sorted = [...nums].filter((n) => n >= 1 && n <= total_pages).sort((a, b) => a - b)
  const out = []
  let prev = 0
  for (const n of sorted) {
    if (n - prev > 1) out.push({ type: 'gap', key: `gap-${n}` })
    out.push({ type: 'page', n, key: n })
    prev = n
  }
  return out
})

// ---------- 详情弹窗 ----------
const detailDialog = reactive({ visible: false, row: null })

function openDetail(row) {
  detailDialog.row = row
  detailDialog.visible = true
}

function onRowClick(payload) {
  const row = payload && payload.row ? payload.row : payload
  if (row && row.id != null) openDetail(row)
}

onMounted(() => {
  load()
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
}
.toolbar-meta {
  font-size: 12px;
}
.export-btns {
  display: flex;
  gap: var(--space-2);
}

.logs-toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-3);
}
.search-box {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 220px;
  flex: 1;
  padding: 0 10px;
  height: 34px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-surface-2);
  color: var(--color-text-muted);
}
.search-box .input {
  border: none;
  background: transparent;
  padding: 0;
  height: 100%;
}
.search-box .input:focus {
  outline: none;
  box-shadow: none;
}
.time-range {
  display: flex;
  align-items: center;
  gap: 8px;
}

.input {
  padding: 7px 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-surface-2);
  color: var(--color-text);
  font-size: 12.5px;
  font-family: inherit;
}
.input:focus {
  outline: none;
  border-color: var(--color-primary);
  box-shadow: var(--focus-ring);
}

.quick-btns {
  display: flex;
  gap: 6px;
}

.error-bar {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--color-danger);
  border-radius: var(--radius-sm);
  background: var(--color-danger-soft);
  color: var(--color-danger);
  font-size: 13px;
}

.table-wrap {
  overflow-x: auto;
}

.detail-link {
  border: none;
  background: none;
  padding: 0;
  color: var(--color-primary);
  cursor: pointer;
  font-size: 12.5px;
  font-family: inherit;
  text-align: left;
  max-width: 210px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.detail-link:hover {
  text-decoration: underline;
}

.pager {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-top: var(--space-3);
}
.pager__size {
  display: flex;
  align-items: center;
  gap: 6px;
}
.pager__gap {
  color: var(--color-text-muted);
  padding: 0 4px;
}
.pager__num--active {
  background: var(--color-primary);
  border-color: var(--color-primary);
  color: var(--color-primary-text);
}

.detail-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: var(--space-2) var(--space-4);
}
@media (max-width: 767px) {
  .detail-grid {
    grid-template-columns: 1fr;
  }
}
.detail-item {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
  font-size: 13px;
  color: var(--color-text);
}
.detail-label {
  flex: none;
  min-width: 72px;
  color: var(--color-text-muted);
  font-size: 12px;
}
.detail-block {
  margin-top: var(--space-3);
}
.detail-pre {
  margin: var(--space-2) 0 0;
  padding: var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-surface-2);
  color: var(--color-text-soft);
  font-family: var(--font-mono);
  font-size: 12px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-all;
  max-height: 320px;
  overflow-y: auto;
}
.wrap {
  word-break: break-all;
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
.btn:hover:not(:disabled) {
  background: var(--color-surface-3);
  border-color: var(--color-border-strong);
}
.btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
</style>

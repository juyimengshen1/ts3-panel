<template>
  <div ref="rootEl" class="line-chart" :style="{ height: height + 'px' }"></div>
</template>

<script setup>
import { onMounted, onUnmounted, ref, watch } from 'vue'
import * as echarts from 'echarts/core'
import { LineChart, BarChart } from 'echarts/charts'
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'

echarts.use([LineChart, BarChart, GridComponent, LegendComponent, TooltipComponent, CanvasRenderer])

const props = defineProps({
  // series: Array<{ name: String, color?: String, data: Array<[number, number]> }>
  series: { type: Array, default: () => [] },
  height: { type: Number, default: 280 },
  yFormatter: { type: Function, default: null },
  area: { type: Boolean, default: false },
})

const rootEl = ref(null)
let chart = null
let resizeObserver = null
let themeObserver = null

// 主题取色：优先 series.color，否则按序用主题 CSS 变量（图表 fallback 允许少量兜底色）
const PALETTE_VARS = ['--color-primary', '--color-warning', '--color-success', '--color-danger', '--color-info']
const PALETTE_FALLBACK = ['#4f8cff', '#f59e0b', '#22c55e', '#ef4444', '#06b6d4']

function cssVar(name, fallback) {
  if (typeof document === 'undefined') return fallback
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name)
  return (raw || '').trim() || fallback
}

function palette() {
  return PALETTE_VARS.map((v, i) => cssVar(v, PALETTE_FALLBACK[i]))
}

function pad2(n) {
  return n < 10 ? '0' + n : String(n)
}

// 中文时间格式：11月29日 14:05
function formatChartTime(ts) {
  const d = new Date(Number(ts))
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getMonth() + 1}月${d.getDate()}日 ${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

function axisTime(ts) {
  const d = new Date(Number(ts))
  if (Number.isNaN(d.getTime())) return ''
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

function escapeHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]))
}

function buildOption() {
  const pal = palette()
  const textSoft = cssVar('--color-text-soft', '#8b98a9')
  const border = cssVar('--color-border', '#2b3648')
  const list = Array.isArray(props.series) ? props.series.filter(Boolean) : []
  const multi = list.length > 1

  // 判断所有数据点是否都是整数（在线人数/频道数这类计数轴），据此收紧 Y 轴刻度
  const allValues = list.flatMap((s) => (Array.isArray(s.data) ? s.data : []).map((p) => (Array.isArray(p) ? p[1] : p)))
  const finiteVals = allValues.map(Number).filter((n) => Number.isFinite(n))
  const allIntegers = finiteVals.length > 0 && finiteVals.every((n) => Number.isInteger(n))
  const maxValue = finiteVals.length ? Math.max(...finiteVals) : 0

  return {
    animationDuration: 260,
    grid: { left: 8, right: 14, top: multi ? 34 : 14, bottom: 8, containLabel: true },
    legend: multi
      ? { top: 0, left: 0, itemWidth: 14, itemHeight: 8, icon: 'roundRect', textStyle: { color: textSoft, fontSize: 12 } }
      : undefined,
    tooltip: {
      trigger: 'axis',
      confine: true,
      // tooltip 固定深色背景（图表内允许固定色）
      backgroundColor: 'rgba(15, 23, 42, 0.94)',
      borderColor: 'rgba(148, 163, 184, 0.25)',
      borderWidth: 1,
      padding: [8, 12],
      textStyle: { color: '#e6edf6', fontSize: 12 },
      axisPointer: { type: 'line', lineStyle: { color: 'rgba(148, 163, 184, 0.35)' } },
      formatter(params) {
        const items = Array.isArray(params) ? params : [params]
        if (!items.length || !items[0]) return ''
        const firstVal = items[0].value
        const ts = Array.isArray(firstVal) ? firstVal[0] : items[0].axisValue
        let html = `<div style="opacity:.72;margin-bottom:4px">${escapeHtml(formatChartTime(ts))}</div>`
        for (const p of items) {
          const raw = Array.isArray(p.value) ? p.value[1] : p.value
          const shown = props.yFormatter ? props.yFormatter(raw) : raw
          html += '<div style="display:flex;align-items:center;gap:8px;line-height:22px">' +
            `<span style="width:8px;height:8px;border-radius:50%;background:${escapeHtml(p.color)};flex:none"></span>` +
            `<span>${escapeHtml(p.seriesName)}</span>` +
            `<span style="margin-left:auto;font-weight:600;font-variant-numeric:tabular-nums">${escapeHtml(String(shown))}</span>` +
            '</div>'
        }
        return html
      },
    },
    xAxis: {
      type: 'time',
      axisLine: { lineStyle: { color: border } },
      axisTick: { show: false },
      splitLine: { show: false },
      axisLabel: { color: textSoft, fontSize: 11, formatter: (v) => axisTime(v) },
    },
    yAxis: {
      type: 'value',
      min: 0,
      // 整数序列（在线人数等）强制按 1 递增，避免出现 1/1/1/0/0/0 的重复刻度
      minInterval: allIntegers ? 1 : undefined,
      splitNumber: allIntegers && maxValue <= 8 ? maxValue || 1 : 5,
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: {
        color: textSoft,
        fontSize: 11,
        formatter: (v) => (props.yFormatter ? props.yFormatter(v) : String(v)),
      },
      splitLine: { lineStyle: { color: border, type: 'dashed', opacity: 0.55 } },
    },
    series: list.map((s, i) => {
      const color = s.color || pal[i % pal.length]
      return {
        name: s.name || `系列${i + 1}`,
        type: 'line',
        smooth: true,
        showSymbol: false,
        symbolSize: 6,
        data: Array.isArray(s.data) ? s.data : [],
        lineStyle: { color, width: 2 },
        itemStyle: { color },
        areaStyle: props.area ? { color, opacity: 0.14 } : undefined,
        emphasis: { focus: 'series' },
      }
    }),
  }
}

// merge=true：数据更新，setOption notMerge:false；merge=false：主题切换全量重绘
function render(merge) {
  if (!chart) return
  chart.setOption(buildOption(), { notMerge: !merge })
}

onMounted(() => {
  if (!rootEl.value) return
  chart = echarts.init(rootEl.value, undefined, { renderer: 'canvas' })
  render(true)

  resizeObserver = new ResizeObserver(() => {
    if (chart) chart.resize()
  })
  resizeObserver.observe(rootEl.value)

  // 主题切换（<html data-theme>）时重绘
  themeObserver = new MutationObserver(() => render(false))
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
})

onUnmounted(() => {
  if (resizeObserver) resizeObserver.disconnect()
  if (themeObserver) themeObserver.disconnect()
  if (chart) {
    chart.dispose()
    chart = null
  }
})

watch(() => props.series, () => render(true), { deep: true })
watch(() => props.area, () => render(true))
watch(() => props.yFormatter, () => render(true))
watch(() => props.height, () => {
  if (chart) chart.resize()
})
</script>

<style scoped>
.line-chart {
  width: 100%;
  min-width: 0;
}
</style>

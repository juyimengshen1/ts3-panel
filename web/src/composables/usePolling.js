import { onUnmounted, ref } from 'vue'

/**
 * 轮询组合式函数
 * @param {Function} fn 每次触发执行的函数（可返回 Promise）
 * @param {number} intervalMs 间隔毫秒
 * @param {{ immediate?: boolean }} options
 * @returns {{ start: Function, stop: Function, active: import('vue').Ref<boolean> }}
 */
export function usePolling(fn, intervalMs = 10000, options = {}) {
  const { immediate = true } = options
  const active = ref(false)
  let timer = null

  function tick() {
    if (typeof document !== 'undefined' && document.hidden) return
    try {
      const out = fn()
      if (out && typeof out.catch === 'function') out.catch(() => {})
    } catch {
      /* 单次失败不打断轮询 */
    }
  }

  function start() {
    if (active.value) return
    active.value = true
    if (immediate) tick()
    timer = setInterval(tick, intervalMs)
  }

  function stop() {
    active.value = false
    if (timer) {
      clearInterval(timer)
      timer = null
    }
  }

  onUnmounted(stop)

  return { start, stop, active }
}

<template>
  <div class="data-table">
    <div class="data-table__scroll">
      <table>
        <thead>
          <tr>
            <th
              v-for="col in columns"
              :key="col.key"
              :style="{ width: col.width, textAlign: col.align || 'left' }"
            >
              {{ col.label }}
            </th>
          </tr>
        </thead>
        <tbody v-if="loading">
          <tr v-for="i in 4" :key="'sk-' + i" class="data-table__skeleton-row">
            <td v-for="col in columns" :key="col.key">
              <span class="skeleton-line"></span>
            </td>
          </tr>
        </tbody>
        <tbody v-else-if="rows.length">
          <tr v-for="(row, index) in rows" :key="row[rowKey] ?? index" @click="$emit('row-click', row, index)">
            <td
              v-for="col in columns"
              :key="col.key"
              :style="{ textAlign: col.align || 'left' }"
              :class="{ mono: col.mono }"
            >
              <slot :name="'cell-' + col.key" :row="row" :value="row[col.key]" :index="index">
                {{ display(row[col.key]) }}
              </slot>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <div v-if="!loading && !rows.length" class="data-table__empty">
      {{ emptyText }}
    </div>
  </div>
</template>

<script setup>
defineProps({
  columns: { type: Array, default: () => [] },
  rows: { type: Array, default: () => [] },
  rowKey: { type: String, default: 'id' },
  loading: { type: Boolean, default: false },
  emptyText: { type: String, default: '暂无数据' },
})
defineEmits(['row-click'])

function display(v) {
  if (v === null || v === undefined || v === '') return '—'
  return String(v)
}
</script>

<style scoped>
.data-table {
  min-width: 0;
}

.data-table__scroll {
  overflow-x: auto;
}

table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}

th {
  padding: var(--space-2) var(--space-3);
  text-align: left;
  font-size: 11.5px;
  font-weight: 560;
  color: var(--color-text-muted);
  text-transform: uppercase;
  letter-spacing: 0.4px;
  white-space: nowrap;
  border-bottom: 1px solid var(--color-border);
  background: var(--color-surface-2);
}

th:first-child {
  border-top-left-radius: var(--radius-sm);
}
th:last-child {
  border-top-right-radius: var(--radius-sm);
}

td {
  padding: var(--space-2) var(--space-3);
  border-bottom: 1px solid var(--color-border);
  color: var(--color-text);
  vertical-align: middle;
}

tbody tr {
  transition: background var(--transition-fast);
}

tbody tr:hover td {
  background: var(--color-surface-2);
}

tbody tr:last-child td {
  border-bottom: none;
}

.data-table__empty {
  padding: var(--space-6) var(--space-4);
  text-align: center;
  font-size: 12.5px;
  color: var(--color-text-muted);
}

.skeleton-line {
  display: block;
  height: 12px;
  width: 80%;
  border-radius: var(--radius-pill);
  background: linear-gradient(
    90deg,
    var(--color-surface-2) 25%,
    var(--color-surface-3) 50%,
    var(--color-surface-2) 75%
  );
  background-size: 200% 100%;
  animation: shimmer 1.4s infinite linear;
}

@keyframes shimmer {
  from {
    background-position: 200% 0;
  }
  to {
    background-position: -200% 0;
  }
}
</style>

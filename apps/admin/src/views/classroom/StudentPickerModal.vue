<template>
  <div class="spm-overlay" @click.self="$emit('close')">
    <div class="spm-modal">
      <div class="spm-head">
        <div>
          <div class="spm-title"><i class="fa-solid fa-user-plus"></i> 添加参课学员</div>
          <div class="spm-sub">从学员库中检索、筛选并勾选参课学员；确定后更新本次课堂教学的学员名单。</div>
        </div>
        <button class="spm-close" title="关闭" @click="$emit('close')"><i class="fa-solid fa-xmark"></i></button>
      </div>

      <div class="spm-body">
        <div class="spm-search-row">
          <i class="fa-solid fa-magnifying-glass"></i>
          <input v-model="keyword" class="input spm-search-input" placeholder="搜索姓名 / 学号 / 手机号；空格或逗号分隔可批量搜索">
        </div>

        <div class="spm-filter-row">
          <select v-model="gradeFilter" class="select spm-filter-select">
            <option value="">全部年级</option>
            <option v-for="g in gradeOptions" :key="g" :value="g">{{ g }}</option>
          </select>
          <select v-model="majorFilter" class="select spm-filter-select">
            <option value="">全部专业</option>
            <option v-for="m in majorOptions" :key="m" :value="m">{{ m }}</option>
          </select>
          <label class="spm-check"><input type="checkbox" v-model="onlyUnselected"> 仅看未添加</label>
          <button class="btn btn-sm" @click="resetFilters"><i class="fa-solid fa-rotate-left"></i> 重置筛选</button>
          <span class="spm-result-count">共 <b>{{ filtered.length }}</b> 名学员</span>
        </div>

        <div class="spm-toolbar">
          <span>已选 <b>{{ selectedIds.length }}</b> 人</span>
          <a class="spm-link" @click="clearSelection">清空已选</a>
        </div>

        <div class="spm-table-wrap">
          <table class="table spm-table">
            <thead>
              <tr>
                <th style="width:44px" class="text-center"><input type="checkbox" :checked="allPageSelected" :indeterminate.prop="somePageSelected && !allPageSelected" title="全选本页" @change="togglePage($event.target.checked)"></th>
                <th style="width:110px">姓名</th>
                <th style="width:90px">学号</th>
                <th style="width:90px">年级</th>
                <th style="width:170px">专业</th>
                <th style="width:140px">手机号</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="s in pagedStudents" :key="s.id" :class="{ 'spm-row-selected': selectedIds.includes(s.id) }" @click="toggleStudent(s.id)">
                <td class="text-center"><input type="checkbox" :value="s.id" v-model="selectedIds" @click.stop></td>
                <td><b>{{ s.name }}</b></td>
                <td>{{ s.studentNo }}</td>
                <td>{{ s.grade }}</td>
                <td>{{ s.major }}</td>
                <td>{{ s.phone }}</td>
              </tr>
            </tbody>
          </table>
          <div v-if="!filtered.length" class="spm-empty"><i class="fa-solid fa-user-slash"></i> 没有符合条件的学员，请调整搜索或筛选条件</div>
        </div>

        <div class="spm-pagination">
          <span class="spm-total">共 {{ filtered.length }} 条</span>
          <div class="spm-page-actions">
            <button class="btn btn-sm" :disabled="page === 1" @click="page--">上一页</button>
            <span class="spm-page-info">{{ page }} / {{ totalPages }}</span>
            <button class="btn btn-sm" :disabled="page === totalPages" @click="page++">下一页</button>
            <select v-model.number="pageSize" class="select spm-page-size">
              <option :value="10">10条/页</option>
              <option :value="20">20条/页</option>
              <option :value="50">50条/页</option>
            </select>
          </div>
        </div>
      </div>

      <div class="spm-foot">
        <span class="spm-foot-tip"><i class="fa-solid fa-circle-info"></i> 点击整行或复选框勾选；已选 {{ selectedIds.length }} 人</span>
        <div class="spm-foot-actions">
          <button class="btn" @click="$emit('close')">取消</button>
          <button class="btn btn-primary" @click="confirm"><i class="fa-solid fa-check"></i> 确定添加（{{ selectedIds.length }} 人）</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
import { STUDENT_DIRECTORY } from '@ai-sp/shared/classroom'

const props = defineProps({
  selected: { type: Array, default: () => [] }
})
const emit = defineEmits(['close', 'confirm'])

const keyword = ref('')
const gradeFilter = ref('')
const majorFilter = ref('')
const onlyUnselected = ref(false)
const page = ref(1)
const pageSize = ref(10)
const selectedIds = ref(props.selected.map(s => s.id))
const knownDirectoryIds = new Set(STUDENT_DIRECTORY.map(s => s.id))
const extraSelected = props.selected.filter(s => !knownDirectoryIds.has(s.id)).map(s => ({ ...s }))

const gradeOptions = [...new Set(STUDENT_DIRECTORY.map(s => s.grade).filter(Boolean))]
const majorOptions = [...new Set(STUDENT_DIRECTORY.map(s => s.major).filter(Boolean))]

const filtered = computed(() => {
  const kws = keyword.value.trim().toLowerCase().split(/[\s,，、;；]+/).filter(Boolean)
  return STUDENT_DIRECTORY.filter(s => {
    if (gradeFilter.value && s.grade !== gradeFilter.value) return false
    if (majorFilter.value && s.major !== majorFilter.value) return false
    if (onlyUnselected.value && selectedIds.value.includes(s.id)) return false
    if (kws.length) {
      const text = `${s.name} ${s.studentNo} ${s.phone || ''}`.toLowerCase()
      if (!kws.some(k => text.includes(k))) return false
    }
    return true
  })
})
const totalPages = computed(() => Math.max(1, Math.ceil(filtered.value.length / pageSize.value)))
const pagedStudents = computed(() => {
  const start = (page.value - 1) * pageSize.value
  return filtered.value.slice(start, start + pageSize.value)
})
const allPageSelected = computed(() => pagedStudents.value.length > 0 && pagedStudents.value.every(s => selectedIds.value.includes(s.id)))
const somePageSelected = computed(() => pagedStudents.value.some(s => selectedIds.value.includes(s.id)))

watch([keyword, gradeFilter, majorFilter, onlyUnselected, pageSize], () => { page.value = 1 })
watch(totalPages, (n) => { if (page.value > n) page.value = n })

function toggleStudent(id) {
  const i = selectedIds.value.indexOf(id)
  if (i >= 0) selectedIds.value.splice(i, 1)
  else selectedIds.value.push(id)
}
function togglePage(checked) {
  const ids = pagedStudents.value.map(s => s.id)
  selectedIds.value = checked ? [...new Set([...selectedIds.value, ...ids])] : selectedIds.value.filter(id => !ids.includes(id))
}
function clearSelection() { selectedIds.value = [] }
function resetFilters() { keyword.value = ''; gradeFilter.value = ''; majorFilter.value = ''; onlyUnselected.value = false; page.value = 1 }
function confirm() {
  const chosen = STUDENT_DIRECTORY.filter(s => selectedIds.value.includes(s.id)).map(s => ({ ...s }))
  emit('confirm', [...chosen, ...extraSelected])
}
</script>

<style scoped>
.spm-overlay { position: fixed; inset: 0; z-index: 3000; display: flex; align-items: center; justify-content: center; padding: 24px; background: rgba(15, 23, 42, .48); }
.spm-modal { width: min(980px, 96vw); max-height: 92vh; display: flex; flex-direction: column; overflow: hidden; border-radius: 14px; background: #fff; box-shadow: 0 22px 75px rgba(15, 23, 42, .25); }
.spm-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; padding: 18px 22px; border-bottom: 1px solid #edf1f6; background: #fafcff; }
.spm-title { font-size: 19px; font-weight: 650; color: #1f2937; }
.spm-title i { margin-right: 6px; color: #2563eb; }
.spm-sub { margin-top: 4px; font-size: 12px; color: #94a3b8; }
.spm-close { width: 32px; height: 32px; border: none; border-radius: 50%; background: #eef2f7; color: #64748b; cursor: pointer; }
.spm-close:hover { background: #e2e8f0; color: #1f2937; }
.spm-body { flex: 1; overflow: hidden; display: flex; flex-direction: column; padding: 14px 22px 0; }
.spm-search-row { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; }
.spm-search-row > i { color: #94a3b8; }
.spm-search-input { flex: 1; }
.spm-filter-row { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 10px; }
.spm-filter-select { width: 136px; }
.spm-check { display: inline-flex; align-items: center; gap: 5px; font-size: 12px; color: #64748b; cursor: pointer; }
.spm-check input { accent-color: #1677ff; }
.spm-result-count { margin-left: auto; font-size: 12px; color: #94a3b8; }
.spm-result-count b { color: #2563eb; }
.spm-toolbar { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; font-size: 12px; color: #64748b; }
.spm-toolbar b { color: #2563eb; font-size: 14px; }
.spm-link { color: #2563eb; cursor: pointer; font-size: 12px; }
.spm-table-wrap { flex: 1; overflow-y: auto; border: 1px solid #e9eef5; border-radius: 9px; }
.spm-table { width: 100%; min-width: 0; table-layout: fixed; }
.spm-table th, .spm-table td { white-space: normal; word-break: break-word; padding: 10px 12px; text-align: left; }
.spm-table tbody tr { cursor: pointer; }
.spm-row-selected { background: #f0f8ff; }
.spm-table input[type=checkbox] { width: 15px; height: 15px; accent-color: #1677ff; cursor: pointer; }
.spm-empty { padding: 34px 16px; text-align: center; color: #94a3b8; font-size: 13px; }
.spm-empty i { margin-right: 6px; }
.spm-pagination { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 10px 0; }
.spm-total { font-size: 12px; color: #94a3b8; }
.spm-page-actions { display: flex; align-items: center; gap: 6px; }
.spm-page-info { margin: 0 4px; font-size: 12px; color: #64748b; white-space: nowrap; }
.spm-page-size { width: 108px; height: 30px; font-size: 12px; }
.spm-foot { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 12px 22px; border-top: 1px solid #edf1f6; background: #fafbfd; }
.spm-foot-tip { font-size: 11px; color: #94a3b8; }
.spm-foot-tip i { margin-right: 4px; }
.spm-foot-actions { display: flex; gap: 8px; flex-shrink: 0; }
.spm-foot-actions .btn i { margin-right: 4px; }
</style>

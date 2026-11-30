<script setup lang="ts">
import { ref } from 'vue'
import Swal from 'sweetalert2'
import type { ScheduleData } from '../types'
import { showPatientInfo } from '../utils/patient-info'

const props = withDefaults(
  defineProps<{
    data: ScheduleData
    isHoliday?: boolean
  }>(),
  {
    isHoliday: false,
  },
)

const emit = defineEmits<{
  (e: 'book', payload: { time: string; therapist: string }): void
}>()

const selectedEntry = ref<string | null>(null)

function toggleSelected(key: string) {
  selectedEntry.value = selectedEntry.value === key ? null : key
}

function getEntryClass(
  status: string,
  isSelected: boolean,
  isHoliday: boolean,
  hasNote: boolean,
): string {
  const base = `p-3.5 border-b ${isHoliday ? 'border-[#FCD34D]' : 'border-[#DCE6F2]'} cursor-pointer transition-all duration-200 last:border-b-0`
  if (isHoliday) {
    const selectedClass = isSelected
      ? 'ring-2 ring-inset ring-[#F59E0B]'
      : ''
    return `${base} bg-[#FEF3C7] text-[#78350F] ${selectedClass}`
  }
  const statusClass = hasNote
    ? 'bg-[#FEF9C3]'
    : status === 'AVAILABLE'
      ? 'bg-[#DCFCE7]'
      : status === 'BLOCKED'
        ? 'bg-[#F8FAFC]'
        : status === 'BOOKED'
          ? 'bg-[#F5F9FF]'
          : 'bg-white'
  const selectedClass = isSelected ? 'ring-2 ring-inset ring-[#2F59A8]' : ''
  return `${base} ${statusClass} ${selectedClass}`
}

function parseBooked(content: string) {
  const [name, phone] = content.split('|')
  return { name: name?.trim() ?? '', phone: phone?.trim() ?? '' }
}

function showPatientInfoForCell(time: string, emp: string) {
  const cell = props.data.appointments[`${time}-${emp}`]
  if (!cell) return

  showPatientInfo({
    name: parseBooked(cell.content).name,
    patientId: cell.patientId,
  })
}

function formatNoteTime(value?: string | null): string {
  if (!value) return ''
  const normalized = value.replace(/(\.\d{3})\d+/, '$1')
  const date = new Date(normalized)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString('th-TH', {
    day: 'numeric',
    month: 'short',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
}

function showNote(time: string, emp: string) {
  const cell = props.data.appointments[`${time}-${emp}`]
  if (!cell?.note) return

  const patientName = parseBooked(cell.content).name
  const byline = [
    cell.noteBy ? `โดย ${escapeHtml(cell.noteBy)}` : '',
    cell.noteAt ? escapeHtml(formatNoteTime(cell.noteAt)) : '',
  ]
    .filter(Boolean)
    .join(' • ')

  Swal.fire({
    title: 'โน๊ตการเปลี่ยนแปลง',
    html: `
      <div style="text-align:left;font-size:0.95rem;line-height:1.6">
        ${
          patientName
            ? `<div style="margin-bottom:0.6rem;font-weight:400">คนไข้เดิม: ${escapeHtml(patientName)}</div>`
            : ''
        }
        <div style="font-weight:700;margin-bottom:0.25rem">รายละเอียดการเปลี่ยนแปลง:</div>
        <div style="white-space:pre-line;font-weight:700">${escapeHtml(cell.note)}</div>
        ${
          byline
            ? `<div style="margin-top:0.75rem;color:#b45309;font-size:0.82rem">${byline}</div>`
            : ''
        }
      </div>
    `,
    background: '#fffbeb',
    color: '#78350f',
    confirmButtonColor: '#f59e0b',
    confirmButtonText: 'ปิด',
    customClass: { popup: 'booking-note-popup' },
  })
}
</script>

<template>
  <div v-if="!props.data.times.length" class="text-center py-8 text-gray-500">
    ไม่มีตารางเวลาในวันที่เลือก
  </div>
  <div v-else class="space-y-4">
    <!-- Status legend -->
    <div
      v-if="!props.isHoliday"
      class="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-[#C2D1E7] bg-[#F8FBFF] px-4 py-3 text-sm text-[#475569]"
    >
      <span class="inline-flex items-center gap-1.5">
        <span class="h-2.5 w-2.5 rounded-full bg-[#22C55E]"></span>
        ว่าง
      </span>
      <span class="inline-flex items-center gap-1.5">
        <span class="h-2.5 w-2.5 rounded-full bg-[#3B82F6]"></span>
        มีนัดหมาย
      </span>
      <span class="inline-flex items-center gap-1.5">
        <span class="h-2.5 w-2.5 rounded-full bg-[#94A3B8]"></span>
        ล็อคคิว
      </span>
      <span class="inline-flex items-center gap-1.5">
        <span class="h-2.5 w-2.5 rounded-full bg-[#F59E0B]"></span>
        มีโน๊ตการเปลี่ยนแปลง
      </span>
    </div>

    <div
      v-for="time in props.data.times"
      :key="time"
      class="rounded-xl border shadow-sm overflow-hidden"
      :class="
        props.isHoliday
          ? 'border-[#FCD34D] bg-[#FFFBEB]'
          : 'border-[#AABBDD] bg-white'
      "
    >
      <div
        class="px-5 py-3.5 font-semibold text-[1.2rem] border-b"
        :class="
          props.isHoliday
            ? 'border-[#FCD34D] bg-[#FDE68A] text-[#78350F]'
            : 'border-[#AABBDD] bg-[#F0F6FC] text-[#2F59A8]'
        "
      >
        {{ time }}
      </div>
      <div class="py-2">
        <template
          v-if="
            props.data.employees.some(
              (emp) =>
                props.data.appointments[`${time}-${emp}`]?.status !==
                'OFF_SCHEDULE',
            )
          "
        >
          <div
            v-for="emp in props.data.employees"
            :key="`${time}-${emp}`"
          >
            <div
              v-if="
                props.data.appointments[`${time}-${emp}`]?.status !==
                'OFF_SCHEDULE'
              "
              :class="
                getEntryClass(
                  props.data.appointments[`${time}-${emp}`]?.status ?? '',
                  selectedEntry === `${time}-${emp}`,
                  props.isHoliday,
                  !!props.data.appointments[`${time}-${emp}`]?.note,
                )
              "
              @click="toggleSelected(`${time}-${emp}`)"
            >
              <div
                class="font-semibold flex items-center gap-2.5 mb-2 text-[1.05rem] text-[#1E3A5F]"
              >
                <i class="fa-solid fa-user"></i>
                {{ emp }}
              </div>
              <div class="pl-7">
                <template
                  v-if="
                    props.data.appointments[`${time}-${emp}`]?.status ===
                    'BOOKED'
                  "
                >
                  <button
                    type="button"
                    class="inline-block cursor-pointer text-left font-semibold text-[#212121] transition-colors"
                    :class="
                      props.isHoliday
                        ? 'hover:text-[#92400E]'
                        : 'hover:text-[#2F59A8]'
                    "
                    title="ดูข้อมูลคนไข้และคัดลอกเลขบัตรประชาชน"
                    @click.stop="showPatientInfoForCell(time, emp)"
                  >
                    {{
                      parseBooked(
                        props.data.appointments[`${time}-${emp}`]?.content ??
                          '',
                      ).name
                    }}
                  </button>
                  <div class="text-[0.9em] text-[#555]">
                    {{
                      parseBooked(
                        props.data.appointments[`${time}-${emp}`]?.content ??
                          '',
                      ).phone
                    }}
                  </div>
                </template>
                <template
                  v-else-if="
                    props.data.appointments[`${time}-${emp}`]?.status ===
                    'NOTE_HOLD'
                  "
                >
                  <div
                    v-if="
                      parseBooked(
                        props.data.appointments[`${time}-${emp}`]?.content ??
                          '',
                      ).name
                    "
                    class="font-semibold text-[#212121]"
                  >
                    {{
                      parseBooked(
                        props.data.appointments[`${time}-${emp}`]?.content ??
                          '',
                      ).name
                    }}
                  </div>
                  <div
                    v-if="
                      parseBooked(
                        props.data.appointments[`${time}-${emp}`]?.content ??
                          '',
                      ).phone
                    "
                    class="text-[0.9em] text-[#555]"
                  >
                    {{
                      parseBooked(
                        props.data.appointments[`${time}-${emp}`]?.content ??
                          '',
                      ).phone
                    }}
                  </div>
                </template>
                <template
                  v-else-if="
                    props.data.appointments[`${time}-${emp}`]?.status ===
                    'BLOCKED'
                  "
                >
                  <span
                    class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-sm font-medium"
                    :class="
                      props.isHoliday
                        ? 'bg-[#FDE68A] text-[#92400E]'
                        : 'bg-[#E2E8F0] text-[#475569]'
                    "
                  >
                    <i class="fa-solid fa-lock"></i>
                    ล็อคคิว
                  </span>
                  <div
                    class="mt-1 text-sm"
                    :class="props.isHoliday ? 'text-[#92400E]' : 'text-[#64748B]'"
                  >
                    {{ props.data.appointments[`${time}-${emp}`]?.content }}
                  </div>
                </template>
                <template
                  v-else-if="
                    props.data.appointments[`${time}-${emp}`]?.status ===
                    'AVAILABLE'
                  "
                >
                  <button
                    v-if="!props.isHoliday"
                    type="button"
                    class="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#16A34A] px-2.5 py-1 text-sm font-semibold text-white transition hover:bg-[#15803D]"
                    @click.stop="emit('book', { time, therapist: emp })"
                  >
                    <span class="h-1.5 w-1.5 rounded-full bg-white"></span>
                    ว่าง
                  </button>
                  <span
                    v-else
                    class="inline-flex items-center gap-1.5 rounded-full bg-[#F59E0B] px-2.5 py-1 text-sm font-semibold text-white"
                  >
                    <span class="h-1.5 w-1.5 rounded-full bg-white"></span>
                    ว่าง
                  </span>
                </template>
                <button
                  v-if="props.data.appointments[`${time}-${emp}`]?.note"
                  type="button"
                  class="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-[#D97706] bg-white px-3 py-1.5 text-xs font-bold text-[#92400E] transition hover:bg-[#F59E0B] hover:text-white"
                  @click.stop="showNote(time, emp)"
                >
                  <i class="fa-solid fa-note-sticky"></i>
                  ดูโน๊ต
                </button>
              </div>
            </div>
          </div>
        </template>
        <div v-else class="p-3.5 text-center text-gray-400">
          ไม่มีนัดหมาย
        </div>
      </div>
    </div>
  </div>
</template>

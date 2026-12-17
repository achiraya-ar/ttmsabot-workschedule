<script setup lang="ts">
import { ref, watch, onMounted, onUnmounted, computed } from 'vue'
import Swal from 'sweetalert2'
import ScheduleTable from './ScheduleTable.vue'
import ScheduleCards from './ScheduleCards.vue'
import BookingModal from './BookingModal.vue'
import CancellationModal from './CancellationModal.vue'
import { getDailyScheduleData } from '../services/supabase'
import type { ScheduleData } from '../types'
import { getMaxDateString } from '../utils/date'

const props = defineProps<{
  currentDate: string
  windowWidth: number
}>()

const emit = defineEmits<{
  (e: 'logout'): void
  (e: 'schedule-loaded', data: ScheduleData): void
}>()

const selectedDate = ref(props.currentDate)
const scheduleData = ref<ScheduleData | null>(null)
const isLoading = ref(false)
const bookingSlot = ref<{ time: string; therapist: string } | null>(null)
const isCancellationOpen = ref(false)

const isMobile = computed(() => props.windowWidth <= 768)

function formatToThaiDate(dateString: string) {
  const date = new Date(dateString + 'T00:00:00')
  return date.toLocaleDateString('th-TH', { year: 'numeric', month: 'long', day: 'numeric' })
}

async function loadSchedule(date: string, silent = false) {
  if (!silent) {
    isLoading.value = true
    scheduleData.value = null
  }
  try {
    const data = await getDailyScheduleData(date)
    scheduleData.value = data
    emit('schedule-loaded', data)
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'เกิดข้อผิดพลาดที่ไม่คาดคิด'
    if (!silent) {
      Swal.fire({ icon: 'error', title: 'การโหลดข้อมูลตารางนัดหมายล้มเหลว', text: message })
    }
  } finally {
    if (!silent) isLoading.value = false
  }
}

function refreshOnFocus() {
  if (document.visibilityState === 'visible' && selectedDate.value) {
    void loadSchedule(selectedDate.value, true)
  }
}

function handleBookSlot(payload: { time: string; therapist: string }) {
  bookingSlot.value = payload
}

function closeBooking() {
  bookingSlot.value = null
}

async function handleBooked() {
  bookingSlot.value = null
  await loadSchedule(selectedDate.value)
}

function handleCancelled(date: string) {
  isCancellationOpen.value = false
  if (selectedDate.value === date) {
    void loadSchedule(selectedDate.value)
  }
}

watch(selectedDate, (newDate) => {
  void loadSchedule(newDate)
})

onMounted(() => {
  void loadSchedule(selectedDate.value)
  window.addEventListener('focus', refreshOnFocus)
  document.addEventListener('visibilitychange', refreshOnFocus)
})

onUnmounted(() => {
  window.removeEventListener('focus', refreshOnFocus)
  document.removeEventListener('visibilitychange', refreshOnFocus)
})
</script>

<template>
  <div>
    <div class="text-[1.4rem] font-semibold text-[#00796B] mb-4">แสดงข้อมูลตารางนัดหมาย</div>

    <div class="flex justify-between items-center mb-7 pb-5 border-b border-[#AABBDD] flex-wrap gap-5 max-[768px]:flex-col max-[768px]:items-stretch">
      <div class="flex items-center gap-3">
        <label for="date-selector" class="font-semibold">เลือกวันที่:</label>
        <input
          id="date-selector"
          v-model="selectedDate"
          type="date"
          :max="getMaxDateString()"
          class="px-3 py-2.5 border border-[#AABBDD] rounded-md text-[1.05rem] font-[Prompt] focus:outline-none focus:border-[#2F59A8] focus:shadow-[0_0_0_4px_rgba(47,89,168,0.2)]"
        />
      </div>
      <div class="flex flex-wrap items-center gap-3 max-[768px]:w-full max-[768px]:flex-col">
        <button
          type="button"
          class="inline-flex items-center justify-center gap-2 rounded-md border border-[#2F59A8] bg-white px-5 py-3 text-[1.05rem] font-medium text-[#2F59A8] transition hover:bg-[#EAF2FF] hover:shadow-md max-[768px]:w-full"
          title="ค้นหา พิมพ์ใบนัด และยกเลิกคิว"
          @click="isCancellationOpen = true"
        >
          <i class="fa-solid fa-magnifying-glass"></i>
          ตรวจสอบ/ยกเลิกคิว
        </button>
        <button
          type="button"
          class="inline-flex h-[46px] w-[46px] items-center justify-center rounded-md border-none bg-[#C62828] text-[1.05rem] text-white transition-all duration-200 hover:bg-[#B71C1C] hover:shadow-md focus:outline-none focus-visible:ring-4 focus-visible:ring-[#C62828]/20 max-[768px]:w-full"
          title="ออกจากระบบ"
          aria-label="ออกจากระบบ"
          @click="emit('logout')"
        >
          <i class="fa-solid fa-sign-out-alt"></i>
        </button>
      </div>
    </div>

    <div
      class="text-[1.2rem] font-semibold text-[#212121] mb-7 p-4 bg-[#F0F6FC] border border-[#AABBDD] rounded-lg text-center max-[768px]:text-[1.15rem] max-[768px]:p-3"
    >
      ข้อมูลวันที่: {{ formatToThaiDate(selectedDate) }}
    </div>

    <div v-if="isLoading" class="text-center py-16 text-[1.8rem] text-[#2F59A8]">
      <i class="fas fa-spinner fa-spin text-5xl block mb-3"></i>
      <p class="text-base mt-3">กำลังโหลดข้อมูล...</p>
    </div>

    <template v-else-if="scheduleData">
      <div
        v-if="scheduleData.isHoliday"
        class="mb-4 flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-amber-800"
      >
        <i class="fa-solid fa-calendar-xmark mt-1"></i>
        <div>
          <p class="m-0 font-semibold">
            วันหยุด: {{ scheduleData.holidayDescription || 'วันหยุด' }}
          </p>
          <p class="m-0 mt-1 text-sm text-amber-700">
            ไม่สามารถจองคิวในวันนี้ได้
          </p>
        </div>
      </div>

      <ScheduleTable
        v-if="!isMobile"
        :data="scheduleData"
        :is-holiday="scheduleData.isHoliday"
        @book="handleBookSlot"
      />
      <ScheduleCards
        v-else
        :data="scheduleData"
        :is-holiday="scheduleData.isHoliday"
        @book="handleBookSlot"
      />
    </template>

    <BookingModal
      :open="!!bookingSlot"
      :date="selectedDate"
      :time="bookingSlot?.time ?? ''"
      :therapist="bookingSlot?.therapist ?? ''"
      @close="closeBooking"
      @booked="handleBooked"
    />

    <CancellationModal
      :open="isCancellationOpen"
      @close="isCancellationOpen = false"
      @cancelled="handleCancelled"
    />
  </div>
</template>

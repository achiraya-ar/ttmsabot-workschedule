<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import Swal from 'sweetalert2'
import {
  cancelBooking,
  findUpcomingBookings,
} from '../services/supabase'
import type { Booking } from '../types'
import { formatThaiDate } from '../utils/date'
import { formatThaiId } from '../utils/patient-info'
import { createPrintAllSlip, createPrintSlip } from '../utils/print'
import { validateThaiId } from '../utils/validators'

const props = defineProps<{
  open: boolean
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'cancelled', date: string): void
}>()

const inputRef = ref<HTMLInputElement | null>(null)
const searchId = ref('')
const isSearching = ref(false)
const hasSearched = ref(false)
const bookings = ref<Booking[]>([])
const searchError = ref('')
const cancellingId = ref<string | null>(null)

const patientLabel = computed(() => {
  const first = bookings.value[0]
  if (!first) return ''

  const name =
    `${first.patient_first_name ?? ''} ${first.patient_last_name ?? ''}`.trim()
  return name || formatThaiId(first.patient_id) || first.patient_id || ''
})

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
}

function resetState() {
  searchId.value = ''
  bookings.value = []
  hasSearched.value = false
  searchError.value = ''
  isSearching.value = false
  cancellingId.value = null
}

function handleSearchIdInput() {
  const digits = searchId.value.replace(/\D/g, '').slice(0, 13)
  if (digits !== searchId.value) {
    searchId.value = digits
  }
  searchError.value = ''
}

async function handleSearch() {
  if (isSearching.value) return

  const id = searchId.value.trim()
  if (!validateThaiId(id)) {
    searchError.value = 'รูปแบบเลขบัตรประชาชนไม่ถูกต้อง'
    return
  }

  isSearching.value = true
  searchError.value = ''
  hasSearched.value = false
  bookings.value = []

  try {
    const { data, error } = await findUpcomingBookings(id)
    if (error) throw error

    bookings.value = data ?? []
    hasSearched.value = true
  } catch (err) {
    await Swal.fire({
      icon: 'error',
      title: 'ค้นหารายการนัดหมายไม่สำเร็จ',
      text: err instanceof Error ? err.message : 'กรุณาลองใหม่อีกครั้ง',
    })
  } finally {
    isSearching.value = false
  }
}

async function handleCancel(booking: Booking) {
  if (cancellingId.value) return

  const name =
    `${booking.patient_first_name ?? ''} ${booking.patient_last_name ?? ''}`.trim()

  const result = await Swal.fire({
    title: 'ยืนยันการยกเลิกนัดหมาย?',
    html: `
      <div style="text-align:left;padding:0 1rem;font-size:0.95rem;line-height:1.7">
        ${
          name
            ? `<p style="margin:0 0 0.35rem"><strong>ผู้ป่วย:</strong> ${escapeHtml(name)}</p>`
            : ''
        }
        <p style="margin:0 0 0.35rem"><strong>วันที่:</strong> ${escapeHtml(formatThaiDate(booking.booking_date))}</p>
        <p style="margin:0 0 0.35rem"><strong>เวลา:</strong> ${escapeHtml(booking.booking_time.slice(0, 5))} น.</p>
        <p style="margin:0 0 0.75rem"><strong>นักบำบัด:</strong> ${escapeHtml(booking.therapist_name)}</p>
        <p style="margin:0">คุณต้องการยกเลิกนัดหมายนี้ใช่หรือไม่?</p>
      </div>
    `,
    icon: 'warning',
    showCancelButton: true,
    confirmButtonText: 'ยืนยันยกเลิก',
    cancelButtonText: 'ปิด',
    confirmButtonColor: '#C62828',
  })

  if (!result.isConfirmed) return

  cancellingId.value = booking.booking_id

  try {
    const { data, error } = await cancelBooking(booking)
    if (error) throw error
    if (!data?.success) {
      throw new Error(data?.message || 'ไม่สามารถยกเลิกนัดหมายได้')
    }

    await Swal.fire({
      icon: 'success',
      title: 'ยกเลิกนัดหมายแล้ว',
      text: `${name || 'ผู้ป่วย'} • ${formatThaiDate(booking.booking_date)} เวลา ${booking.booking_time.slice(0, 5)} น.`,
      confirmButtonText: 'ตกลง',
    })

    emit('cancelled', booking.booking_date)

    const { data: refreshed, error: refreshError } =
      await findUpcomingBookings(searchId.value.trim())
    if (!refreshError) {
      bookings.value = refreshed ?? []
      hasSearched.value = true
    }
  } catch (err) {
    await Swal.fire({
      icon: 'error',
      title: 'เกิดข้อผิดพลาด',
      text: err instanceof Error ? err.message : 'กรุณาลองใหม่อีกครั้ง',
    })
  } finally {
    cancellingId.value = null
  }
}

watch(
  () => props.open,
  async (isOpen) => {
    if (!isOpen) return
    resetState()
    await nextTick()
    inputRef.value?.focus()
  },
)
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-[100] flex items-end justify-center bg-[#0B1F3A]/55 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      @click.self="!cancellingId && emit('close')"
    >
      <div
        class="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-[0_24px_80px_rgba(15,23,42,0.35)] sm:rounded-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cancellation-title"
      >
        <div
          class="flex items-start justify-between gap-4 border-b border-[#DCE6F2] px-5 py-4 sm:px-6"
        >
          <div>
            <p
              class="font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-[#C62828]"
            >
              Booking Lookup
            </p>
            <h2
              id="cancellation-title"
              class="mt-1 text-xl font-bold text-[#1E293B]"
            >
              ตรวจสอบ/ยกเลิกคิว
            </h2>
          </div>
          <button
            type="button"
            class="flex h-9 w-9 items-center justify-center rounded-lg text-[#64748B] transition hover:bg-[#F0F6FC] hover:text-[#2F59A8] disabled:cursor-not-allowed disabled:opacity-50"
            :disabled="!!cancellingId"
            aria-label="ปิดหน้าต่างตรวจสอบคิว"
            @click="emit('close')"
          >
            <i class="fa-solid fa-xmark"></i>
          </button>
        </div>

        <div class="flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          <form class="space-y-3" @submit.prevent="handleSearch">
            <div>
              <label
                for="cancellation-patient-id"
                class="mb-2 block text-sm font-semibold text-[#212121]"
              >
                เลขบัตรประชาชน 13 หลักของผู้ป่วย
                <span class="text-[#C62828]">*</span>
              </label>
              <div class="flex flex-col gap-2 sm:flex-row">
                <div class="relative flex-1">
                  <i
                    class="fa-solid fa-id-card pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-sm text-[#7B8FAE]"
                  ></i>
                  <input
                    id="cancellation-patient-id"
                    ref="inputRef"
                    v-model="searchId"
                    type="tel"
                    inputmode="numeric"
                    maxlength="13"
                    autocomplete="off"
                    placeholder="กรอกเลขบัตรประชาชน 13 หลัก"
                    class="w-full rounded-xl border border-[#C2D1E7] bg-[#F8FBFF] py-3 pl-11 pr-4 text-[1rem] tracking-[0.08em] text-[#212121] outline-none transition placeholder:tracking-normal placeholder:text-[#9AAABF] focus:border-[#2F59A8] focus:bg-white focus:ring-4 focus:ring-[#2F59A8]/15"
                    :disabled="isSearching"
                    @input="handleSearchIdInput"
                  />
                </div>
                <button
                  type="submit"
                  class="inline-flex items-center justify-center gap-2 rounded-xl bg-[#2F59A8] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#204A8B] disabled:cursor-not-allowed disabled:opacity-60"
                  :disabled="isSearching"
                >
                  <i
                    :class="
                      isSearching
                        ? 'fa-solid fa-circle-notch fa-spin'
                        : 'fa-solid fa-magnifying-glass'
                    "
                  ></i>
                  {{ isSearching ? 'กำลังค้นหา...' : 'ค้นหา' }}
                </button>
              </div>
              <p v-if="searchError" class="mt-2 text-sm text-[#B42318]">
                <i class="fa-solid fa-circle-exclamation"></i>
                {{ searchError }}
              </p>
            </div>
          </form>

          <div
            v-if="hasSearched && bookings.length === 0"
            class="mt-5 rounded-xl border border-[#FCD34D] bg-[#FFFBEB] px-4 py-5 text-center text-sm text-[#92400E]"
          >
            <i class="fa-solid fa-circle-info mr-1"></i>
            ไม่พบรายการนัดหมายล่วงหน้าสำหรับเลขบัตรประชาชนนี้
          </div>

          <template v-else-if="bookings.length > 0">
            <div
              class="mt-5 flex flex-wrap items-center justify-between gap-2 border-b border-[#EDF2F9] pb-2"
            >
              <div class="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <p class="text-sm font-semibold text-[#1E3A5F]">
                  <i class="fa-solid fa-user mr-1"></i>
                  {{ patientLabel }}
                </p>
                <p class="text-xs text-[#64748B]">
                  พบ {{ bookings.length }} รายการ
                </p>
              </div>
              <button
                type="button"
                class="inline-flex items-center gap-1.5 rounded-lg border border-[#00796B] bg-white px-3 py-1.5 text-xs font-semibold text-[#00796B] transition hover:bg-[#00796B] hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                :disabled="!!cancellingId"
                @click="createPrintAllSlip(bookings)"
              >
                <i class="fa-solid fa-print"></i>
                พิมพ์ทั้งหมด
              </button>
            </div>

            <div class="mt-3 space-y-2.5">
              <div
                v-for="booking in bookings"
                :key="booking.booking_id"
                class="rounded-xl border border-[#DCE6F2] bg-white p-3.5 shadow-sm"
              >
                <div
                  class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <p class="font-semibold text-[#1E293B]">
                      <i
                        class="fa-regular fa-calendar mr-1.5 text-[#2F59A8]"
                      ></i>
                      {{ formatThaiDate(booking.booking_date) }}
                    </p>
                    <p class="mt-1 text-sm text-[#475569]">
                      <i class="fa-regular fa-clock mr-1"></i>
                      {{ booking.booking_time.slice(0, 5) }} น.
                      <span class="mx-1 text-[#CBD5E1]">•</span>
                      <i class="fa-solid fa-user-doctor mr-1"></i>
                      {{ booking.therapist_name }}
                    </p>
                  </div>
                  <div class="flex flex-wrap gap-2">
                    <button
                      type="button"
                      class="inline-flex items-center justify-center gap-2 rounded-xl bg-[#00796B] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#00695C] disabled:cursor-not-allowed disabled:opacity-60"
                      :disabled="!!cancellingId"
                      @click="createPrintSlip(booking)"
                    >
                      <i class="fa-solid fa-print"></i>
                      พิมพ์ใบนัด
                    </button>
                    <button
                      type="button"
                      class="inline-flex items-center justify-center gap-2 rounded-xl bg-[#C62828] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#B71C1C] disabled:cursor-not-allowed disabled:opacity-60"
                      :disabled="!!cancellingId"
                      @click="handleCancel(booking)"
                    >
                      <i
                        :class="
                          cancellingId === booking.booking_id
                            ? 'fa-solid fa-circle-notch fa-spin'
                            : 'fa-solid fa-trash-can'
                        "
                      ></i>
                      {{
                        cancellingId === booking.booking_id
                          ? 'กำลังยกเลิก...'
                          : 'ยกเลิกคิว'
                      }}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </template>

          <div
            class="mt-5 flex justify-end border-t border-[#EDF2F9] pt-4"
          >
            <button
              type="button"
              class="inline-flex items-center justify-center rounded-xl border border-[#C2D1E7] bg-white px-4 py-2.5 text-sm font-semibold text-[#475569] transition hover:bg-[#F8FBFF] disabled:cursor-not-allowed disabled:opacity-50"
              :disabled="!!cancellingId"
              @click="emit('close')"
            >
              ปิด
            </button>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

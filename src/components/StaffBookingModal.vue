<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import Swal from 'sweetalert2'
import {
  checkPatientRegistration,
  getDailyScheduleData,
  processBooking,
  registerPatient,
  updateBookingsPatientData,
  updatePatientRegistration,
} from '../services/supabase'
import type { RegisteredPatient, ScheduleData } from '../types'
import { formatThaiId } from '../utils/patient-info'
import {
  formatThaiDate,
  getMaxDateString,
  getTodayString,
} from '../utils/date'
import { validateThaiId } from '../utils/validators'

const props = defineProps<{
  open: boolean
  defaultDate: string
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'booked', date: string): void
}>()

type Step = 'patient' | 'slot'

const todayString = getTodayString()
const maxDateString = getMaxDateString()

const step = ref<Step>('patient')
const inputRef = ref<HTMLInputElement | null>(null)

const patientIdInput = ref('')
const lookedUpId = ref('')
const foundPatient = ref<RegisteredPatient | null>(null)
const firstName = ref('')
const lastName = ref('')
const phone = ref('')
const isLookingUp = ref(false)
const lookupError = ref('')

const selectedDate = ref(todayString)
const slotData = ref<ScheduleData | null>(null)
const isLoadingSlots = ref(false)
const selectedTime = ref('')
const selectedTherapist = ref('')
const isSubmitting = ref(false)

const availableSlotRows = computed(() => {
  const data = slotData.value
  if (!data || data.isHoliday) return []

  return data.times
    .map((time) => ({
      time,
      therapists: data.employees.filter(
        (employee) =>
          data.appointments[`${time}-${employee}`]?.status === 'AVAILABLE',
      ),
    }))
    .filter((row) => row.therapists.length > 0)
})

const patientName = computed(() =>
  `${firstName.value} ${lastName.value}`.trim(),
)

function resetState() {
  step.value = 'patient'
  patientIdInput.value = ''
  lookedUpId.value = ''
  foundPatient.value = null
  firstName.value = ''
  lastName.value = ''
  phone.value = ''
  isLookingUp.value = false
  lookupError.value = ''
  selectedDate.value =
    props.defaultDate && props.defaultDate >= todayString
      ? props.defaultDate
      : todayString
  slotData.value = null
  isLoadingSlots.value = false
  selectedTime.value = ''
  selectedTherapist.value = ''
  isSubmitting.value = false
}

function handlePatientIdInput() {
  const digits = patientIdInput.value.replace(/\D/g, '').slice(0, 13)
  if (digits !== patientIdInput.value) {
    patientIdInput.value = digits
  }

  lookupError.value = ''
  lookedUpId.value = ''
  foundPatient.value = null
  firstName.value = ''
  lastName.value = ''
  phone.value = ''
}

async function lookupPatient() {
  if (isLookingUp.value) return

  const id = patientIdInput.value.trim()
  if (!validateThaiId(id)) {
    lookupError.value = 'รูปแบบเลขบัตรประชาชนไม่ถูกต้อง'
    return
  }

  isLookingUp.value = true
  lookupError.value = ''

  try {
    const { data, error } = await checkPatientRegistration(id)
    if (error) throw error

    lookedUpId.value = id
    foundPatient.value = data

    if (data) {
      firstName.value = data.first_name ?? ''
      lastName.value = data.last_name ?? ''
      phone.value = data.phone_number ?? ''
    } else {
      firstName.value = ''
      lastName.value = ''
      phone.value = ''
    }
  } catch (err) {
    lookupError.value =
      err instanceof Error ? err.message : 'เกิดข้อผิดพลาด กรุณาลองใหม่'
  } finally {
    isLookingUp.value = false
  }
}

async function loadSlots() {
  isLoadingSlots.value = true
  slotData.value = null
  selectedTime.value = ''
  selectedTherapist.value = ''

  try {
    slotData.value = await getDailyScheduleData(selectedDate.value)
  } catch (err) {
    await Swal.fire({
      icon: 'error',
      title: 'โหลดช่วงเวลาว่างไม่สำเร็จ',
      text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด',
    })
  } finally {
    isLoadingSlots.value = false
  }
}

async function goToSlotStep() {
  if (!lookedUpId.value) {
    lookupError.value = 'กรุณาตรวจสอบเลขบัตรประชาชนก่อน'
    return
  }

  if (!firstName.value.trim() || !lastName.value.trim() || !phone.value.trim()) {
    lookupError.value = 'กรุณากรอกชื่อ นามสกุล และเบอร์โทรให้ครบถ้วน'
    return
  }

  lookupError.value = ''
  step.value = 'slot'
  await loadSlots()
}

function goBackToPatient() {
  step.value = 'patient'
}

function selectSlot(time: string, therapist: string) {
  selectedTime.value = time
  selectedTherapist.value = therapist
}

function isSelectedSlot(time: string, therapist: string) {
  return selectedTime.value === time && selectedTherapist.value === therapist
}

async function confirmBooking() {
  if (isSubmitting.value) return

  if (!selectedTime.value || !selectedTherapist.value) {
    await Swal.fire({
      icon: 'warning',
      title: 'กรุณาเลือกช่วงเวลา',
      text: 'เลือกวันและช่วงเวลาว่างก่อนยืนยันการจอง',
    })
    return
  }

  const trimmedFirstName = firstName.value.trim()
  const trimmedLastName = lastName.value.trim()
  const trimmedPhone = phone.value.trim()

  if (!trimmedFirstName || !trimmedLastName || !trimmedPhone) {
    step.value = 'patient'
    lookupError.value = 'กรุณากรอกชื่อ นามสกุล และเบอร์โทรให้ครบถ้วน'
    return
  }

  isSubmitting.value = true

  try {
    const original = foundPatient.value
    const hasPatientDataChanged =
      !original ||
      trimmedFirstName !== (original.first_name ?? '') ||
      trimmedLastName !== (original.last_name ?? '') ||
      trimmedPhone !== (original.phone_number ?? '')

    if (!original) {
      const { error } = await registerPatient({
        patient_id: lookedUpId.value,
        first_name: trimmedFirstName,
        last_name: trimmedLastName,
        phone_number: trimmedPhone,
        can_self_book: false,
      })
      if (error) throw error
    } else if (hasPatientDataChanged) {
      const { error: patientError } = await updatePatientRegistration(
        lookedUpId.value,
        {
          first_name: trimmedFirstName,
          last_name: trimmedLastName,
          phone_number: trimmedPhone,
        },
      )
      if (patientError) throw patientError

      const { error: bookingDataError } = await updateBookingsPatientData(
        lookedUpId.value,
        {
          first_name: trimmedFirstName,
          last_name: trimmedLastName,
          phone_number: trimmedPhone,
        },
      )
      if (bookingDataError) throw bookingDataError
    }

    const { data: result, error: bookingError } = await processBooking({
      date: selectedDate.value,
      time: selectedTime.value,
      therapist: selectedTherapist.value,
      patientId: lookedUpId.value,
      patientFirstName: trimmedFirstName,
      patientLastName: trimmedLastName,
      patientPhone: trimmedPhone,
    })

    if (bookingError) throw bookingError

    if (!result?.success) {
      await Swal.fire({
        icon: 'error',
        title: 'จองคิวไม่สำเร็จ',
        text: result?.message || 'กรุณาลองใหม่อีกครั้ง',
      })
      return
    }

    await Swal.fire({
      icon: 'success',
      title: 'จองคิวสำเร็จ',
      text: `${patientName.value} • ${formatThaiDate(selectedDate.value)} เวลา ${selectedTime.value} น. • ${selectedTherapist.value}`,
      confirmButtonText: 'ตกลง',
    })

    emit('booked', selectedDate.value)
    emit('close')
  } catch (err) {
    await Swal.fire({
      icon: 'error',
      title: 'เกิดข้อผิดพลาด',
      text: err instanceof Error ? err.message : 'กรุณาลองใหม่อีกครั้ง',
    })
  } finally {
    isSubmitting.value = false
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

watch(selectedDate, () => {
  if (props.open && step.value === 'slot') {
    void loadSlots()
  }
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-[100] flex items-end justify-center bg-[#0B1F3A]/55 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      @click.self="!isSubmitting && emit('close')"
    >
      <div
        class="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-[0_24px_80px_rgba(15,23,42,0.35)] sm:rounded-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="staff-booking-title"
      >
        <div
          class="flex items-start justify-between gap-4 border-b border-[#DCE6F2] px-5 py-4 sm:px-6"
        >
          <div>
            <p
              class="font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-[#2F59A8]"
            >
              Staff Booking
            </p>
            <h2
              id="staff-booking-title"
              class="mt-1 text-xl font-bold text-[#1E293B]"
            >
              จองคิวให้ผู้ป่วย
            </h2>
          </div>
          <button
            type="button"
            class="flex h-9 w-9 items-center justify-center rounded-lg text-[#64748B] transition hover:bg-[#F0F6FC] hover:text-[#2F59A8] disabled:cursor-not-allowed disabled:opacity-50"
            :disabled="isSubmitting"
            aria-label="ปิดหน้าต่างจองคิว"
            @click="emit('close')"
          >
            <i class="fa-solid fa-xmark"></i>
          </button>
        </div>

        <div class="flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          <!-- Step indicator -->
          <div class="mb-5 flex items-center gap-2 text-xs font-semibold">
            <span
              class="flex h-6 w-6 items-center justify-center rounded-full transition-colors"
              :class="
                step === 'patient'
                  ? 'bg-[#2F59A8] text-white'
                  : 'bg-[#E2E8F0] text-[#475569]'
              "
            >
              1
            </span>
            <span
              :class="
                step === 'patient' ? 'text-[#2F59A8]' : 'text-[#94A3B8]'
              "
            >
              ข้อมูลผู้ป่วย
            </span>
            <span class="mx-1 h-px flex-1 bg-[#DCE6F2]"></span>
            <span
              class="flex h-6 w-6 items-center justify-center rounded-full transition-colors"
              :class="
                step === 'slot'
                  ? 'bg-[#2F59A8] text-white'
                  : 'bg-[#E2E8F0] text-[#475569]'
              "
            >
              2
            </span>
            <span
              :class="step === 'slot' ? 'text-[#2F59A8]' : 'text-[#94A3B8]'"
            >
              เลือกวันเวลา
            </span>
          </div>

          <!-- Step 1: patient -->
          <div v-if="step === 'patient'" class="space-y-4">
            <div>
              <label
                for="staff-booking-patient-id"
                class="mb-2 block text-sm font-semibold text-[#212121]"
              >
                เลขบัตรประชาชน 13 หลัก
                <span class="text-[#C62828]">*</span>
              </label>
              <div class="flex flex-col gap-2 sm:flex-row">
                <div class="relative flex-1">
                  <i
                    class="fa-solid fa-id-card pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-sm text-[#7B8FAE]"
                  ></i>
                  <input
                    id="staff-booking-patient-id"
                    ref="inputRef"
                    v-model="patientIdInput"
                    type="tel"
                    inputmode="numeric"
                    maxlength="13"
                    autocomplete="off"
                    placeholder="กรอกเลขบัตรประชาชน 13 หลัก"
                    class="w-full rounded-xl border border-[#C2D1E7] bg-[#F8FBFF] py-3 pl-11 pr-4 text-[1rem] tracking-[0.08em] text-[#212121] outline-none transition placeholder:tracking-normal placeholder:text-[#9AAABF] focus:border-[#2F59A8] focus:bg-white focus:ring-4 focus:ring-[#2F59A8]/15"
                    :disabled="isLookingUp || isSubmitting"
                    @input="handlePatientIdInput"
                    @keyup.enter="lookupPatient"
                  />
                </div>
                <button
                  type="button"
                  class="inline-flex items-center justify-center gap-2 rounded-xl bg-[#2F59A8] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#204A8B] disabled:cursor-not-allowed disabled:opacity-60"
                  :disabled="isLookingUp || isSubmitting"
                  @click="lookupPatient"
                >
                  <i
                    :class="
                      isLookingUp
                        ? 'fa-solid fa-circle-notch fa-spin'
                        : 'fa-solid fa-magnifying-glass'
                    "
                  ></i>
                  {{ isLookingUp ? 'กำลังตรวจสอบ...' : 'ตรวจสอบ' }}
                </button>
              </div>
              <p v-if="lookupError" class="mt-2 text-sm text-[#B42318]">
                <i class="fa-solid fa-circle-exclamation"></i>
                {{ lookupError }}
              </p>
            </div>

            <template v-if="lookedUpId">
              <div
                v-if="foundPatient"
                class="flex items-start gap-2.5 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm leading-6 text-green-800"
              >
                <i class="fa-solid fa-circle-check mt-0.5"></i>
                <span>
                  พบข้อมูลผู้ป่วยในระบบ — ตรวจสอบหรือแก้ไขข้อมูลก่อนจองได้
                </span>
              </div>
              <div
                v-else
                class="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-800"
              >
                <i class="fa-solid fa-user-plus mt-0.5"></i>
                <span>
                  ไม่พบผู้ป่วยในระบบ — เมื่อยืนยันการจอง ระบบจะลงทะเบียนใหม่ให้
                  โดยยังไม่เปิดให้ผู้ป่วยจองคิวเองผ่านหน้าเว็บ
                </span>
              </div>

              <div class="grid gap-3 sm:grid-cols-2">
                <div>
                  <label
                    for="staff-booking-first-name"
                    class="mb-1.5 block text-sm font-semibold text-[#212121]"
                  >
                    ชื่อ <span class="text-[#C62828]">*</span>
                  </label>
                  <input
                    id="staff-booking-first-name"
                    v-model="firstName"
                    type="text"
                    autocomplete="off"
                    placeholder="ชื่อผู้ป่วย"
                    class="w-full rounded-xl border border-[#C2D1E7] bg-[#F8FBFF] px-4 py-3 text-[0.95rem] text-[#212121] outline-none transition placeholder:text-[#9AAABF] focus:border-[#2F59A8] focus:bg-white focus:ring-4 focus:ring-[#2F59A8]/15"
                    :disabled="isSubmitting"
                  />
                </div>
                <div>
                  <label
                    for="staff-booking-last-name"
                    class="mb-1.5 block text-sm font-semibold text-[#212121]"
                  >
                    นามสกุล <span class="text-[#C62828]">*</span>
                  </label>
                  <input
                    id="staff-booking-last-name"
                    v-model="lastName"
                    type="text"
                    autocomplete="off"
                    placeholder="นามสกุลผู้ป่วย"
                    class="w-full rounded-xl border border-[#C2D1E7] bg-[#F8FBFF] px-4 py-3 text-[0.95rem] text-[#212121] outline-none transition placeholder:text-[#9AAABF] focus:border-[#2F59A8] focus:bg-white focus:ring-4 focus:ring-[#2F59A8]/15"
                    :disabled="isSubmitting"
                  />
                </div>
                <div class="sm:col-span-2">
                  <label
                    for="staff-booking-phone"
                    class="mb-1.5 block text-sm font-semibold text-[#212121]"
                  >
                    เบอร์โทรศัพท์ <span class="text-[#C62828]">*</span>
                  </label>
                  <input
                    id="staff-booking-phone"
                    v-model="phone"
                    type="tel"
                    inputmode="tel"
                    autocomplete="off"
                    placeholder="เบอร์โทรศัพท์ผู้ป่วย"
                    class="w-full rounded-xl border border-[#C2D1E7] bg-[#F8FBFF] px-4 py-3 text-[0.95rem] text-[#212121] outline-none transition placeholder:text-[#9AAABF] focus:border-[#2F59A8] focus:bg-white focus:ring-4 focus:ring-[#2F59A8]/15"
                    :disabled="isSubmitting"
                  />
                </div>
              </div>
            </template>

            <div
              class="flex flex-col-reverse gap-2 border-t border-[#EDF2F9] pt-4 sm:flex-row sm:justify-end"
            >
              <button
                type="button"
                class="inline-flex items-center justify-center rounded-xl border border-[#C2D1E7] bg-white px-4 py-3 text-sm font-semibold text-[#475569] transition hover:bg-[#F8FBFF] disabled:cursor-not-allowed disabled:opacity-50"
                :disabled="isSubmitting"
                @click="emit('close')"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                class="inline-flex items-center justify-center gap-2 rounded-xl bg-[#2F59A8] px-5 py-3 text-sm font-semibold text-white shadow-[0_8px_20px_rgba(47,89,168,0.24)] transition hover:bg-[#204A8B] disabled:cursor-not-allowed disabled:opacity-50"
                :disabled="!lookedUpId || isSubmitting"
                @click="goToSlotStep"
              >
                ถัดไป: เลือกวันเวลา
                <i class="fa-solid fa-chevron-right text-xs"></i>
              </button>
            </div>
          </div>

          <!-- Step 2: date + slot -->
          <div v-else class="space-y-4">
            <div
              class="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-[#DCE6F2] bg-[#F0F6FC] px-4 py-3 text-sm text-[#334155]"
            >
              <i class="fa-solid fa-user text-[#2F59A8]"></i>
              <span class="font-semibold">{{ patientName }}</span>
              <span class="text-[#94A3B8]">•</span>
              <span class="font-variant-numeric tracking-[0.03em]">
                {{ formatThaiId(lookedUpId) }}
              </span>
            </div>

            <div>
              <label
                for="staff-booking-date"
                class="mb-1.5 block text-sm font-semibold text-[#212121]"
              >
                เลือกวันที่ <span class="text-[#C62828]">*</span>
              </label>
              <input
                id="staff-booking-date"
                v-model="selectedDate"
                type="date"
                :min="todayString"
                :max="maxDateString"
                class="w-full rounded-xl border border-[#C2D1E7] bg-[#F8FBFF] px-4 py-3 text-[0.95rem] text-[#212121] outline-none transition focus:border-[#2F59A8] focus:bg-white focus:ring-4 focus:ring-[#2F59A8]/15 sm:max-w-xs"
                :disabled="isLoadingSlots || isSubmitting"
              />
            </div>

            <div
              class="overflow-hidden rounded-xl border border-[#C2D1E7] bg-white"
            >
              <div
                class="flex items-center gap-2 border-b border-[#DCE6F2] bg-[#F8FBFF] px-4 py-2.5 text-sm font-semibold text-[#1E3A5F]"
              >
                <i class="fa-regular fa-clock"></i>
                ช่วงเวลาว่าง
                <span class="ml-auto text-xs font-normal text-[#64748B]">
                  แสดงเฉพาะช่วงเวลาที่จองได้
                </span>
              </div>

              <div
                v-if="isLoadingSlots"
                class="px-4 py-8 text-center text-[#2F59A8]"
              >
                <i class="fa-solid fa-spinner fa-spin mr-2"></i>
                กำลังโหลดช่วงเวลาว่าง...
              </div>

              <div
                v-else-if="slotData?.isHoliday"
                class="px-4 py-6 text-center text-sm text-amber-800"
              >
                <i class="fa-solid fa-calendar-xmark mr-1"></i>
                วันหยุด: {{ slotData.holidayDescription || 'วันหยุด' }} —
                ไม่สามารถจองคิวในวันนี้ได้
              </div>

              <div
                v-else-if="availableSlotRows.length === 0"
                class="px-4 py-6 text-center text-sm text-[#64748B]"
              >
                <i class="fa-regular fa-circle-xmark mr-1"></i>
                ไม่พบช่วงเวลาว่างสำหรับวันที่เลือก กรุณาเลือกวันอื่น
              </div>

              <div v-else class="max-h-64 overflow-y-auto p-2">
                <div
                  v-for="row in availableSlotRows"
                  :key="row.time"
                  class="flex gap-2.5 border-b border-[#EDF2F9] px-2 py-2.5 last:border-b-0"
                >
                  <div
                    class="w-14 shrink-0 pt-1.5 text-sm font-bold tabular-nums text-[#1E3A5F]"
                  >
                    {{ row.time }}
                  </div>
                  <div class="flex flex-wrap gap-1.5">
                    <button
                      v-for="therapist in row.therapists"
                      :key="`${row.time}-${therapist}`"
                      type="button"
                      class="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition"
                      :class="
                        isSelectedSlot(row.time, therapist)
                          ? 'border-[#2F59A8] bg-[#2F59A8] text-white shadow-sm'
                          : 'border-green-300 bg-white text-[#166534] hover:bg-green-50'
                      "
                      :disabled="isSubmitting"
                      @click="selectSlot(row.time, therapist)"
                    >
                      <i
                        :class="
                          isSelectedSlot(row.time, therapist)
                            ? 'fa-solid fa-check'
                            : 'fa-solid fa-user-doctor'
                        "
                      ></i>
                      {{ therapist }}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div
              v-if="selectedTime"
              class="flex items-start gap-2.5 rounded-xl border border-[#2F59A8] bg-[#EAF2FF] px-4 py-3 text-sm text-[#1E3A5F]"
            >
              <i class="fa-solid fa-calendar-check mt-0.5"></i>
              <span>
                เลือก
                <strong>{{ formatThaiDate(selectedDate) }}</strong>
                เวลา <strong>{{ selectedTime }} น.</strong>
                — นักบำบัด <strong>{{ selectedTherapist }}</strong>
              </span>
            </div>

            <div
              class="flex flex-col-reverse gap-2 border-t border-[#EDF2F9] pt-4 sm:flex-row sm:justify-between"
            >
              <button
                type="button"
                class="inline-flex items-center justify-center gap-2 rounded-xl border border-[#C2D1E7] bg-white px-4 py-3 text-sm font-semibold text-[#475569] transition hover:bg-[#F8FBFF] disabled:cursor-not-allowed disabled:opacity-50"
                :disabled="isSubmitting"
                @click="goBackToPatient"
              >
                <i class="fa-solid fa-arrow-left text-xs"></i>
                ย้อนกลับ
              </button>
              <button
                type="button"
                class="inline-flex items-center justify-center gap-2 rounded-xl bg-[#2F59A8] px-5 py-3 text-sm font-semibold text-white shadow-[0_8px_20px_rgba(47,89,168,0.24)] transition hover:bg-[#204A8B] disabled:cursor-not-allowed disabled:opacity-50"
                :disabled="!selectedTime || isSubmitting"
                @click="confirmBooking"
              >
                <i
                  :class="
                    isSubmitting
                      ? 'fa-solid fa-circle-notch fa-spin'
                      : 'fa-solid fa-calendar-plus'
                  "
                ></i>
                {{ isSubmitting ? 'กำลังจอง...' : 'ยืนยันการจอง' }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

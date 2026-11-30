export interface AppointmentCell {
  status: 'AVAILABLE' | 'BOOKED' | 'BLOCKED' | 'NOTE_HOLD' | 'OFF_SCHEDULE'
  content: string
  /** National ID (เลขบัตรประชาชน) of the booked patient */
  patientId?: string | null
  /** Latest staff note on this booking (shared with personalworkschedule) */
  note?: string | null
  noteBy?: string | null
  noteAt?: string | null
}

export interface ScheduleData {
  employees: string[]
  times: string[]
  appointments: Record<string, AppointmentCell>
  isHoliday: boolean
  holidayDescription: string | null
}

export interface Booking {
  booking_id: string
  therapist_name: string
  booking_date: string
  booking_time: string
  patient_id?: string | null
  patient_first_name: string | null
  patient_last_name: string | null
  patient_phone: string | null
  created_at?: string | null
  status?: string | null
}

/** Staff note attached to a booking in the shared `booking_notes` table */
export interface BookingNote {
  booking_id: string
  booking_date?: string
  booking_time?: string
  therapist_name?: string
  note: string
  patient_name?: string | null
  patient_phone?: string | null
  updated_by: string | null
  updated_at: string | null
}

export interface Schedule {
  therapist_name: string
  time_slots: string[]
  day_of_week: number
}

export interface Blockage {
  therapist_name: string
  block_date: string
  block_time: string
  reason: string | null
}

export interface RegisteredPatient {
  patient_id: string
  first_name: string
  last_name: string
  phone_number: string
  can_self_book: boolean
}

export interface BookingInfo {
  date: string
  time: string
  therapist: string
  patientId: string
  patientFirstName: string
  patientLastName: string
  patientPhone: string
}

export interface BookingResult {
  success: boolean
  message?: string
}

export interface UserProfile {
  id: string
  email: string
  full_name: string
  role: string
  username: string
  can_access_personalworkschedule: boolean
  can_access_workschedule: boolean
  can_access_bookingportalmanager: boolean
}

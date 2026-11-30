import type { Booking } from '../types'
import { formatThaiDate } from './date'

function escapeHtml(value: string | null | undefined): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
}

function getPatientName(booking: Booking): string {
  return `${booking.patient_first_name ?? ''} ${booking.patient_last_name ?? ''}`.trim()
}

function getTime(booking: Booking): string {
  return (booking.booking_time ?? '').slice(0, 5)
}

/** Print an appointment slip for a single booking. */
export function createPrintSlip(booking: Booking): void {
  const html = `
    <div class="slip-container">
      <div class="slip-header">
        <h2>ใบนัดหมาย</h2>
        <p>งานแพทย์แผนไทย โรงพยาบาลสระโบสถ์</p>
      </div>
      <div class="slip-section">
        <h3>ข้อมูลผู้ป่วย</h3>
        <p><strong>ชื่อ-นามสกุล:</strong> ${escapeHtml(getPatientName(booking))}</p>
        <p><strong>เบอร์โทร:</strong> ${escapeHtml(booking.patient_phone || '-')}</p>
      </div>
      <div class="slip-section">
        <h3>ข้อมูลการนัดหมาย</h3>
        <p><strong>ชื่อหมอ:</strong> ${escapeHtml(booking.therapist_name)}</p>
        <p><strong>วันที่:</strong> ${escapeHtml(formatThaiDate(booking.booking_date))}</p>
        <p><strong>เวลา:</strong> ${escapeHtml(getTime(booking))} น.</p>
      </div>
      <div class="slip-footer">
        <p>กรุณามาถึงก่อนเวลานัดหมายและแสดงใบนัดหมายแก่เจ้าหน้าที่<br>กรณีมาล่าช้ากว่ากำหนด ขอความกรุณาท่านทำการจองนัดหมายใหม่</p>
        <p class="contact-info">ติดต่อ งานแพทย์แผนไทย: 082-202-9667 (ในวันเวลาราชการ)</p>
      </div>
    </div>
  `

  triggerPrint(html)
}

/** Print a combined appointment slip for every booking of a patient. */
export function createPrintAllSlip(bookings: Booking[]): void {
  if (!bookings.length) return

  const firstBooking = bookings[0]
  const rows = bookings
    .map(
      (booking) => `
        <tr>
          <td>${escapeHtml(formatThaiDate(booking.booking_date, false))}</td>
          <td>${escapeHtml(getTime(booking))} น.</td>
          <td>${escapeHtml(booking.therapist_name)}</td>
        </tr>
      `,
    )
    .join('')

  const html = `
    <div class="slip-container slip-container--multi">
      <div class="slip-header">
        <h2>ใบนัดหมาย (รวมทุกรายการ)</h2>
        <p>งานแพทย์แผนไทย โรงพยาบาลสระโบสถ์</p>
      </div>
      <div class="slip-section">
        <h3>ข้อมูลผู้ป่วย</h3>
        <p><strong>ชื่อ-นามสกุล:</strong> ${escapeHtml(getPatientName(firstBooking))}</p>
        <p><strong>เบอร์โทร:</strong> ${escapeHtml(firstBooking.patient_phone || '-')}</p>
      </div>
      <div class="slip-section">
        <h3>รายการนัดหมายทั้งหมด (${bookings.length} รายการ)</h3>
        <table class="slip-table">
          <thead>
            <tr><th>วันที่</th><th>เวลา</th><th>ชื่อหมอ</th></tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      <div class="slip-footer">
        <p>กรุณามาถึงก่อนเวลานัดหมายและแสดงใบนัดหมายแก่เจ้าหน้าที่<br>กรณีมาล่าช้ากว่ากำหนด ขอความกรุณาท่านทำการจองนัดหมายใหม่</p>
        <p class="contact-info">ติดต่อ งานแพทย์แผนไทย: 082-202-9667 (ในวันเวลาราชการ)</p>
      </div>
    </div>
  `

  triggerPrint(html)
}

function triggerPrint(htmlContent: string): void {
  const existing = document.getElementById('appointment-slip-print-container')
  if (existing) existing.remove()

  const printElement = document.createElement('div')
  printElement.id = 'appointment-slip-print-container'
  printElement.innerHTML = htmlContent
  document.body.appendChild(printElement)

  window.print()

  let cleaned = false
  const cleanup = () => {
    if (cleaned) return
    cleaned = true
    document.getElementById('appointment-slip-print-container')?.remove()
    window.removeEventListener('afterprint', cleanup)
  }

  window.addEventListener('afterprint', cleanup)
  window.setTimeout(cleanup, 5000)
}

/** Convert a Date to a local YYYY-MM-DD string (not UTC). */
export function formatDateToYYYYMMDD(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function getTodayString(): string {
  return formatDateToYYYYMMDD(new Date())
}

export function getMaxDateString(daysAhead = 29): string {
  const date = new Date()
  date.setDate(date.getDate() + daysAhead)
  return formatDateToYYYYMMDD(date)
}

export function formatThaiDate(
  dateString: string,
  withWeekday = true,
): string {
  if (!dateString) return ''

  const date = new Date(dateString + 'T00:00:00')
  const options: Intl.DateTimeFormatOptions = {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'Asia/Bangkok',
  }
  if (withWeekday) options.weekday = 'long'

  return new Intl.DateTimeFormat('th-TH-u-ca-buddhist', options).format(date)
}

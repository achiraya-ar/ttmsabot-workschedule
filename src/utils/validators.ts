/** Validate a 13-digit Thai national ID (checksum included). */
export function validateThaiId(id: string): boolean {
  const value = id.trim()
  if (!/^\d{13}$/.test(value)) return false

  let sum = 0
  for (let i = 0; i < 12; i++) {
    sum += Number(value.charAt(i)) * (13 - i)
  }

  const checkDigit = (11 - (sum % 11)) % 10
  return checkDigit === Number(value.charAt(12))
}

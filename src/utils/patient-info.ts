import Swal from 'sweetalert2'

export interface PatientInfo {
    name: string
    patientId?: string | null
}

type CopyState = 'idle' | 'copied' | 'error'

function escapeHtml(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;')
}

/** Format a 13-digit Thai national ID as 1-2345-67890-12-3 */
export function formatThaiId(value?: string | null): string {
    const raw = (value ?? '').trim()
    if (!raw) return ''

    const digits = raw.replace(/\D/g, '')
    if (digits.length !== 13) return raw

    return `${digits.slice(0, 1)}-${digits.slice(1, 5)}-${digits.slice(5, 10)}-${digits.slice(10, 12)}-${digits.slice(12)}`
}

/** Copy the raw 13 digits when possible so it can be pasted straight into other systems. */
function getCopyValue(value?: string | null): string {
    const raw = (value ?? '').trim()
    if (!raw) return ''

    const digits = raw.replace(/\D/g, '')
    return digits.length === 13 ? digits : raw
}

async function copyToClipboard(value: string): Promise<boolean> {
    if (!value) return false

    if (navigator.clipboard && window.isSecureContext) {
        try {
            await navigator.clipboard.writeText(value)
            return true
        } catch {
            // Fall back to the legacy API below.
        }
    }

    try {
        const textarea = document.createElement('textarea')
        textarea.value = value
        textarea.setAttribute('readonly', '')
        textarea.style.position = 'fixed'
        textarea.style.top = '-9999px'
        textarea.style.opacity = '0'
        document.body.appendChild(textarea)
        textarea.select()
        const copied = document.execCommand('copy')
        document.body.removeChild(textarea)
        return copied
    } catch {
        return false
    }
}

function setCopyState(button: HTMLButtonElement, state: CopyState): void {
    const label = button.querySelector<HTMLElement>('.patient-info-copy__label')
    const icon = button.querySelector<HTMLElement>('i')

    button.classList.toggle('is-copied', state === 'copied')
    button.classList.toggle('is-error', state === 'error')

    if (label) {
        label.textContent =
            state === 'copied'
                ? 'คัดลอกแล้ว'
                : state === 'error'
                  ? 'ลองอีกครั้ง'
                  : 'คัดลอก'
    }

    if (icon) {
        icon.className =
            state === 'copied'
                ? 'fa-solid fa-check'
                : state === 'error'
                  ? 'fa-solid fa-circle-exclamation'
                  : 'fa-regular fa-copy'
    }
}

/**
 * Show the patient's name and national ID in a styled popup.
 * Each value can be copied to the clipboard with one click.
 */
export function showPatientInfo({ name, patientId }: PatientInfo): void {
    const displayName = name.trim() || 'ไม่ระบุชื่อ'
    const displayId = formatThaiId(patientId)
    const copyId = getCopyValue(patientId)

    const idField = displayId
        ? `
            <div class="patient-info-field patient-info-field--id">
                <span class="patient-info-label">
                    <i class="fa-solid fa-id-card"></i>
                    เลขบัตรประชาชน
                </span>
                <div class="patient-info-value">
                    <span class="patient-info-text patient-info-id">${escapeHtml(displayId)}</span>
                    <button type="button" class="patient-info-copy" data-copy-kind="id">
                        <i class="fa-regular fa-copy"></i>
                        <span class="patient-info-copy__label">คัดลอก</span>
                    </button>
                </div>
            </div>
        `
        : `
            <div class="patient-info-field patient-info-field--id">
                <span class="patient-info-label">
                    <i class="fa-solid fa-id-card"></i>
                    เลขบัตรประชาชน
                </span>
                <div class="patient-info-value">
                    <span class="patient-info-empty">ไม่พบข้อมูลเลขบัตรประชาชน</span>
                </div>
            </div>
        `

    void Swal.fire({
        html: `
            <div class="patient-info">
                <div class="patient-info__hero">
                    <span class="patient-info__avatar">
                        <i class="fa-solid fa-user"></i>
                    </span>
                    <div class="patient-info__heading">
                        <span class="patient-info__eyebrow">Patient Info</span>
                        <h3 class="patient-info__title">ข้อมูลคนไข้</h3>
                    </div>
                </div>
                <div class="patient-info__body">
                    <div class="patient-info-field">
                        <span class="patient-info-label">
                            <i class="fa-solid fa-user"></i>
                            ชื่อ-นามสกุล
                        </span>
                        <div class="patient-info-value">
                            <span class="patient-info-text">${escapeHtml(displayName)}</span>
                            <button type="button" class="patient-info-copy" data-copy-kind="name">
                                <i class="fa-regular fa-copy"></i>
                                <span class="patient-info-copy__label">คัดลอก</span>
                            </button>
                        </div>
                    </div>
                    ${idField}
                </div>
            </div>
        `,
        confirmButtonText: 'ปิด',
        buttonsStyling: false,
        customClass: {
            popup: 'patient-info-popup',
            htmlContainer: 'patient-info-html',
            actions: 'patient-info-actions',
            confirmButton: 'patient-info-confirm',
        },
        didOpen: (popup) => {
            popup
                .querySelectorAll<HTMLButtonElement>('.patient-info-copy')
                .forEach((button) => {
                    button.addEventListener('click', async () => {
                        const value =
                            button.dataset.copyKind === 'id'
                                ? copyId
                                : displayName
                        const copied = await copyToClipboard(value)

                        setCopyState(button, copied ? 'copied' : 'error')
                        window.setTimeout(() => {
                            if (button.isConnected) setCopyState(button, 'idle')
                        }, 1800)
                    })
                })
        },
    })
}

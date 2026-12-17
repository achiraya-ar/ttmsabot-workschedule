import { createClient } from "@supabase/supabase-js";
import type {
  ScheduleData,
  AppointmentCell,
  RegisteredPatient,
  BookingInfo,
  BookingNote,
  BookingResult,
  Booking,
} from "../types";
import { getTodayString } from "../utils/date";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  throw new Error(
    "Missing Supabase environment variables. Define VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your .env",
  );
}

export const supabaseClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

interface ScheduleVersionRow {
  id: number;
  therapist_name: string;
  day_of_week: number;
  time_slots: string[] | null;
  effective_from: string;
}

interface EffectiveSchedule {
  therapist_name: string;
  time_slots: string[];
}

interface BookingRow {
  booking_id: string;
  booking_time: string;
  therapist_name: string;
  patient_id?: string | null;
  patient_first_name?: string | null;
  patient_last_name?: string | null;
  patient_phone?: string | null;
}

function isMissingTableError(error: unknown): boolean {
  return (error as { code?: string } | null)?.code === "42P01";
}

function resolveEffectiveSchedules(
  dateString: string,
  dayOfWeek: number,
  versionRows: ScheduleVersionRow[],
): EffectiveSchedule[] {
  const effective = new Map<string, EffectiveSchedule>();

  versionRows
    .filter(
      (row) => row.day_of_week === dayOfWeek && row.effective_from <= dateString,
    )
    .sort(
      (a, b) =>
        a.effective_from.localeCompare(b.effective_from) || a.id - b.id,
    )
    .forEach((row) => {
      effective.set(row.therapist_name.trim(), {
        therapist_name: row.therapist_name.trim(),
        time_slots: row.time_slots ?? [],
      });
    });

  return [...effective.values()];
}

export async function getDailyScheduleData(
  dateString: string,
): Promise<ScheduleData> {
  const selectedDate = new Date(dateString + "T00:00:00");
  const dayOfWeek = selectedDate.getDay();

  const [versionsRes, bookingsRes, blockagesRes, holidayRes, notesRes] =
    await Promise.all([
      supabaseClient
        .from("schedule_versions")
        .select("id, therapist_name, day_of_week, time_slots, effective_from")
        .eq("day_of_week", dayOfWeek)
        .lte("effective_from", dateString),
      supabaseClient.from("bookings").select("*").eq("booking_date", dateString),
      supabaseClient.from("blockages").select("*").eq("block_date", dateString),
      supabaseClient
        .from("holidays")
        .select("description")
        .eq("holiday_date", dateString)
        .maybeSingle(),
      // Notes are shared with ttmsabot-personalworkschedule. If the
      // booking_notes migration has not been applied yet, the schedule
      // still loads normally without notes.
      supabaseClient
        .from("booking_notes")
        .select(
          "booking_id, booking_date, booking_time, therapist_name, note, patient_name, patient_phone, updated_by, updated_at",
        )
        .eq("booking_date", dateString),
    ]);

  if (versionsRes.error && !isMissingTableError(versionsRes.error)) {
    throw versionsRes.error;
  }
  if (bookingsRes.error) throw bookingsRes.error;
  if (blockagesRes.error) throw blockagesRes.error;
  if (holidayRes.error) throw holidayRes.error;
  if (notesRes.error && !isMissingTableError(notesRes.error)) {
    console.warn("Failed to load booking notes:", notesRes.error.message);
  }

  const holidayDescription = holidayRes.data?.description ?? null;
  const isHoliday = !!holidayRes.data;

  const onDutySchedules = resolveEffectiveSchedules(
    dateString,
    dayOfWeek,
    (versionsRes.data ?? []) as ScheduleVersionRow[],
  ).filter((schedule) => schedule.time_slots.length > 0);
  const bookingsForDate = (bookingsRes.data ?? []) as BookingRow[];
  const blockagesForDate = blockagesRes.data ?? [];

  const notesByBookingId = new Map<string, BookingNote>();
  const notesBySlot = new Map<string, BookingNote>();
  const notesForDate: BookingNote[] = notesRes.error
    ? []
    : ((notesRes.data ?? []) as BookingNote[]);
  const activeBookingIds = new Set(
    bookingsForDate.map((booking) => booking.booking_id),
  );

  notesForDate.forEach((note) => {
    if (note.booking_id && !notesByBookingId.has(note.booking_id)) {
      notesByBookingId.set(note.booking_id, note);
    }

    // Only notes whose booking is gone act as a slot hold.
    if (note.booking_id && activeBookingIds.has(note.booking_id)) return;

    const noteTime = (note.booking_time ?? "").substring(0, 5);
    const noteTherapist = (note.therapist_name ?? "").trim();
    if (noteTime && noteTherapist) {
      const slotKey = `${noteTime}-${noteTherapist}`;
      if (!notesBySlot.has(slotKey)) {
        notesBySlot.set(slotKey, note);
      }
    }
  });

  const employees = [
    ...new Set([
      ...onDutySchedules.map((r) => r.therapist_name.trim()),
      ...bookingsForDate.map((b) => b.therapist_name.trim()),
      ...blockagesForDate.map((bl) => bl.therapist_name.trim()),
      ...notesForDate.map((note) => (note.therapist_name ?? "").trim()),
    ]),
  ]
    .filter(Boolean)
    .sort();

  if (employees.length === 0) {
    return {
      employees: [],
      times: [],
      appointments: {},
      isHoliday,
      holidayDescription,
    };
  }

  const allTimesSet = new Set<string>();
  onDutySchedules.forEach((row) => {
    row.time_slots.forEach((time: string) => allTimesSet.add(time.trim()));
  });
  bookingsForDate.forEach((b) =>
    allTimesSet.add(b.booking_time.substring(0, 5)),
  );
  blockagesForDate.forEach((bl) =>
    allTimesSet.add(bl.block_time.substring(0, 5)),
  );
  notesForDate.forEach((note) => {
    if (note.booking_time) {
      allTimesSet.add(note.booking_time.substring(0, 5));
    }
  });

  const times = Array.from(allTimesSet).sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true }),
  );

  const appointments: Record<string, AppointmentCell> = {};

  times.forEach((time) => {
    employees.forEach((employee) => {
      const key = `${time}-${employee}`;
      const employeeSchedule = onDutySchedules.find(
        (s) => s.therapist_name.trim() === employee,
      );
      const isOnDuty = employeeSchedule?.time_slots.includes(time);

      const booking = bookingsForDate.find(
        (b) =>
          b.therapist_name.trim() === employee &&
          b.booking_time.substring(0, 5) === time,
      );
      if (booking) {
        const note = notesByBookingId.get(booking.booking_id)
        appointments[key] = {
          status: "BOOKED",
          content: `${booking.patient_first_name ?? ""} ${booking.patient_last_name ?? ""}|${booking.patient_phone ?? ""}`,
          patientId: booking.patient_id ?? null,
          note: note?.note ?? null,
          noteBy: note?.updated_by ?? null,
          noteAt: note?.updated_at ?? null,
        };
        return;
      }

      // The booking was cancelled/deleted, but its note keeps the slot
      // locked until staff delete the note.
      const noteHold = notesBySlot.get(`${time}-${employee.trim()}`);
      if (noteHold) {
        appointments[key] = {
          status: "NOTE_HOLD",
          content: `${noteHold.patient_name ?? ""}|${noteHold.patient_phone ?? ""}`,
          note: noteHold.note,
          noteBy: noteHold.updated_by,
          noteAt: noteHold.updated_at,
        };
        return;
      }

      const blockage = blockagesForDate.find(
        (bl) =>
          bl.therapist_name.trim() === employee &&
          bl.block_time.substring(0, 5) === time,
      );
      if (blockage) {
        appointments[key] = {
          status: "BLOCKED",
          content: blockage.reason ?? "โดยเจ้าของ/ผู้ดูแลระบบ",
        };
        return;
      }

      if (!isOnDuty) {
        appointments[key] = { status: "OFF_SCHEDULE", content: "" };
        return;
      }

      appointments[key] = { status: "AVAILABLE", content: "ว่าง" };
    });
  });

  return { employees, times, appointments, isHoliday, holidayDescription };
}

const SUPABASE_ERROR_CODE_NO_ROWS = "PGRST116";

export async function checkPatientRegistration(
  patientId: string,
): Promise<{ data: RegisteredPatient | null; error: Error | null }> {
  try {
    const { data, error } = await supabaseClient
      .from("bookings_register")
      .select("*")
      .eq("patient_id", patientId.trim())
      .single();

    if (error && error.code !== SUPABASE_ERROR_CODE_NO_ROWS) throw error;

    return {
      data: (data as RegisteredPatient | null) ?? null,
      error: null,
    };
  } catch (error) {
    return { data: null, error: error as Error };
  }
}

export async function processBooking(
  bookingInfo: BookingInfo,
): Promise<{ data: BookingResult | null; error: Error | null }> {
  try {
    const newBookingId = `BK-${bookingInfo.date.replace(/-/g, "")}-${bookingInfo.time.replace(":", "")}-${bookingInfo.therapist.substring(0, 3).toUpperCase()}-${Date.now().toString().slice(-4)}`;

    const payload = {
      date: bookingInfo.date,
      time: bookingInfo.time,
      therapist: bookingInfo.therapist,
      patientId: bookingInfo.patientId,
      patientFirstName: bookingInfo.patientFirstName,
      patientLastName: bookingInfo.patientLastName,
      patientPhone: bookingInfo.patientPhone,
      bookingId: newBookingId,
    };

    const { data, error } = await supabaseClient.rpc("process_booking", {
      booking_info: payload,
    });

    if (error) throw error;

    return { data: data as BookingResult | null, error: null };
  } catch (error) {
    return { data: null, error: error as Error };
  }
}

export async function registerPatient(
  patient: RegisteredPatient,
): Promise<{ error: Error | null }> {
  try {
    const { error } = await supabaseClient
      .from("bookings_register")
      .insert([patient]);

    if (error) throw error;
    return { error: null };
  } catch (error) {
    return { error: error as Error };
  }
}

export async function updatePatientRegistration(
  patientId: string,
  updates: Pick<
    RegisteredPatient,
    "first_name" | "last_name" | "phone_number"
  >,
): Promise<{ error: Error | null }> {
  try {
    const { data, error } = await supabaseClient
      .from("bookings_register")
      .update(updates)
      .eq("patient_id", patientId.trim())
      .select("patient_id");

    if (error) throw error;
    if (!data || data.length === 0) {
      throw new Error("ไม่พบข้อมูลผู้ป่วยสำหรับอัปเดต");
    }
    return { error: null };
  } catch (error) {
    return { error: error as Error };
  }
}

/** Keep patient data in all existing bookings in sync with the registry. */
export async function updateBookingsPatientData(
  patientId: string,
  updates: Pick<
    RegisteredPatient,
    "first_name" | "last_name" | "phone_number"
  >,
): Promise<{ error: Error | null }> {
  try {
    const { error } = await supabaseClient
      .from("bookings")
      .update({
        patient_first_name: updates.first_name,
        patient_last_name: updates.last_name,
        patient_phone: updates.phone_number,
      })
      .eq("patient_id", patientId.trim())
      .select("booking_id");

    if (error) throw error;
    return { error: null };
  } catch (error) {
    return { error: error as Error };
  }
}

export async function findUpcomingBookings(
  patientId: string,
): Promise<{ data: Booking[] | null; error: Error | null }> {
  try {
    const { data, error } = await supabaseClient
      .from("bookings")
      .select("*")
      .eq("patient_id", patientId.trim())
      .gte("booking_date", getTodayString())
      .order("booking_date", { ascending: true })
      .order("booking_time", { ascending: true });

    if (error) throw error;

    return { data: (data as Booking[] | null) ?? [], error: null };
  } catch (error) {
    return { data: null, error: error as Error };
  }
}

/** Move a booking into `cancellations`, then delete it from `bookings`. */
export async function cancelBooking(
  booking: Booking,
): Promise<{ data: BookingResult | null; error: Error | null }> {
  try {
    const { error: insertError } = await supabaseClient
      .from("cancellations")
      .insert([
        {
          reason: "ยกเลิกโดยเจ้าหน้าที่",
          booking_id: booking.booking_id,
          original_timestamp: booking.created_at ?? null,
          booking_date: booking.booking_date,
          booking_time: booking.booking_time,
          therapist_name: booking.therapist_name,
          patient_id: booking.patient_id ?? null,
          patient_first_name: booking.patient_first_name,
          patient_last_name: booking.patient_last_name,
          patient_phone: booking.patient_phone,
          original_status: booking.status ?? null,
        },
      ]);

    if (insertError) throw insertError;

    const { error: deleteError } = await supabaseClient
      .from("bookings")
      .delete()
      .eq("booking_id", booking.booking_id);

    if (deleteError) throw deleteError;

    return {
      data: { success: true, message: "ยกเลิกการจองสำเร็จ" },
      error: null,
    };
  } catch (error) {
    return { data: null, error: error as Error };
  }
}

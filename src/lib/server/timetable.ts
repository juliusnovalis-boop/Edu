import crypto from "crypto";
import { and, eq, gt, lt, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { courseSessions } from "@/db/schema";

/**
 * ANO-20 — Validation horaire et détection atomique des conflits d'emploi du temps.
 *
 * - Aligné strictement sur `DAYS` (src/spa/lib/types.ts) : Lundi (1) .. Samedi (6).
 * - Protection contre les courses concurrentes via `pg_advisory_xact_lock` triés
 *   (pas de migration SQL destructive, pas de blocage sur salles partagées).
 */

export const DAY_LABELS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"] as const;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export interface NormalizedCourseSession {
  class_id: string;
  subject_id: string | null;
  teacher_id: string | null;
  day_of_week: number;
  start_time: string;
  end_time: string;
  room: string | null;
  school_id: string | null;
}

export type CourseSessionResult =
  | { ok: true; row: Record<string, unknown> }
  | { ok: false; status: number; error: string };

function newSessionId(): string {
  return `${Date.now().toString(36)}-${crypto.randomBytes(6).toString("base64url")}`;
}

function cleanStr(val: unknown): string | null {
  if (val === null || val === undefined) return null;
  const s = String(val).trim();
  return s.length > 0 ? s : null;
}

export function validateCourseSessionInput(
  input: Record<string, unknown>,
): { ok: true; data: NormalizedCourseSession } | { ok: false; status: number; error: string } {
  const classId = cleanStr(input.class_id);
  if (!classId) {
    return { ok: false, status: 400, error: "La classe est requise pour planifier un cours." };
  }

  const rawDay = input.day_of_week;
  const day = typeof rawDay === "number" ? rawDay : Number(String(rawDay ?? "").trim());
  if (!Number.isInteger(day) || day < 1 || day > DAY_LABELS.length) {
    return {
      ok: false,
      status: 400,
      error: `Jour invalide : choisissez une valeur entière entre 1 (Lundi) et ${DAY_LABELS.length} (${DAY_LABELS[DAY_LABELS.length - 1]}).`,
    };
  }

  const startTime = cleanStr(input.start_time);
  const endTime = cleanStr(input.end_time);
  if (!startTime || !TIME_RE.test(startTime)) {
    return { ok: false, status: 400, error: "Heure de début invalide (format HH:MM attendu)." };
  }
  if (!endTime || !TIME_RE.test(endTime)) {
    return { ok: false, status: 400, error: "Heure de fin invalide (format HH:MM attendu)." };
  }
  if (startTime >= endTime) {
    return { ok: false, status: 400, error: "L'heure de début doit être strictement antérieure à l'heure de fin." };
  }

  return {
    ok: true,
    data: {
      class_id: classId,
      subject_id: cleanStr(input.subject_id),
      teacher_id: cleanStr(input.teacher_id),
      day_of_week: day,
      start_time: startTime,
      end_time: endTime,
      room: cleanStr(input.room),
      school_id: cleanStr(input.school_id),
    },
  };
}

async function lockAndCheckConflicts(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  data: NormalizedCourseSession,
  excludeId?: string,
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  // Verrous consultatifs transactionnels triés pour éliminer tout risque d'interblocage
  // et sérialiser deux requêtes concurrentes ciblant la même classe ou le même enseignant.
  const lockKeys = [`timetable:class:${data.class_id}:${data.day_of_week}`];
  if (data.teacher_id) {
    lockKeys.push(`timetable:teacher:${data.teacher_id}:${data.day_of_week}`);
  }
  lockKeys.sort();
  for (const key of lockKeys) {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${key}))`);
  }

  const dayName = DAY_LABELS[data.day_of_week - 1];

  // 1. Conflit de classe : même classe, même jour, chevauchement [start, end[.
  const classConditions = [
    eq(courseSessions.class_id, data.class_id),
    eq(courseSessions.day_of_week, data.day_of_week),
    lt(courseSessions.start_time, data.end_time),
    gt(courseSessions.end_time, data.start_time),
  ];
  if (excludeId) classConditions.push(ne(courseSessions.id, excludeId));

  const [classConflict] = await tx
    .select({
      id: courseSessions.id,
      start_time: courseSessions.start_time,
      end_time: courseSessions.end_time,
    })
    .from(courseSessions)
    .where(and(...classConditions))
    .limit(1);

  if (classConflict) {
    return {
      ok: false,
      status: 409,
      error: `Conflit de classe : un cours existe déjà le ${dayName} de ${classConflict.start_time} à ${classConflict.end_time}.`,
    };
  }

  // 2. Conflit d'enseignant : même enseignant, même jour, y compris inter-établissements.
  //    (Les salles partagées ne sont volontairement pas bloquées.)
  if (data.teacher_id) {
    const teacherConditions = [
      eq(courseSessions.teacher_id, data.teacher_id),
      eq(courseSessions.day_of_week, data.day_of_week),
      lt(courseSessions.start_time, data.end_time),
      gt(courseSessions.end_time, data.start_time),
    ];
    if (excludeId) teacherConditions.push(ne(courseSessions.id, excludeId));

    const [teacherConflict] = await tx
      .select({
        id: courseSessions.id,
        start_time: courseSessions.start_time,
        end_time: courseSessions.end_time,
        school_id: courseSessions.school_id,
      })
      .from(courseSessions)
      .where(and(...teacherConditions))
      .limit(1);

    if (teacherConflict) {
      const crossSchool =
        data.school_id && teacherConflict.school_id && teacherConflict.school_id !== data.school_id;
      return {
        ok: false,
        status: 409,
        error: crossSchool
          ? `Conflit d'enseignant : déjà affecté dans un autre établissement le ${dayName} de ${teacherConflict.start_time} à ${teacherConflict.end_time}.`
          : `Conflit d'enseignant : déjà affecté à un autre cours le ${dayName} de ${teacherConflict.start_time} à ${teacherConflict.end_time}.`,
      };
    }
  }

  return { ok: true };
}

export async function createCourseSessionAtomic(input: Record<string, unknown>): Promise<CourseSessionResult> {
  const validated = validateCourseSessionInput(input);
  if (!validated.ok) return validated;
  const data = validated.data;

  return db.transaction(async (tx) => {
    const conflict = await lockAndCheckConflicts(tx, data);
    if (!conflict.ok) return conflict;

    const [row] = await tx
      .insert(courseSessions)
      .values({
        id: newSessionId(),
        class_id: data.class_id,
        subject_id: data.subject_id,
        teacher_id: data.teacher_id,
        day_of_week: data.day_of_week,
        start_time: data.start_time,
        end_time: data.end_time,
        room: data.room,
        school_id: data.school_id,
        created_at: new Date().toISOString(),
      })
      .returning();

    return { ok: true, row: row as unknown as Record<string, unknown> };
  });
}

export async function updateCourseSessionAtomic(
  id: string,
  existingRow: Record<string, unknown>,
  patch: Record<string, unknown>,
): Promise<CourseSessionResult> {
  const merged: Record<string, unknown> = {
    class_id: "class_id" in patch ? patch.class_id : existingRow.class_id,
    subject_id: "subject_id" in patch ? patch.subject_id : existingRow.subject_id,
    teacher_id: "teacher_id" in patch ? patch.teacher_id : existingRow.teacher_id,
    day_of_week: "day_of_week" in patch ? patch.day_of_week : existingRow.day_of_week,
    start_time: "start_time" in patch ? patch.start_time : existingRow.start_time,
    end_time: "end_time" in patch ? patch.end_time : existingRow.end_time,
    room: "room" in patch ? patch.room : existingRow.room,
    school_id: "school_id" in patch ? patch.school_id : existingRow.school_id,
  };

  const validated = validateCourseSessionInput(merged);
  if (!validated.ok) return validated;
  const data = validated.data;

  return db.transaction(async (tx) => {
    const conflict = await lockAndCheckConflicts(tx, data, id);
    if (!conflict.ok) return conflict;

    const [row] = await tx
      .update(courseSessions)
      .set({
        class_id: data.class_id,
        subject_id: data.subject_id,
        teacher_id: data.teacher_id,
        day_of_week: data.day_of_week,
        start_time: data.start_time,
        end_time: data.end_time,
        room: data.room,
        school_id: data.school_id,
      })
      .where(eq(courseSessions.id, id))
      .returning();

    if (!row) return { ok: false, status: 404, error: "Cours introuvable." };
    return { ok: true, row: row as unknown as Record<string, unknown> };
  });
}

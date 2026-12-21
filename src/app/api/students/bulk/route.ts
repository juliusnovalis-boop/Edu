import { NextRequest, NextResponse } from "next/server";
import { and, asc, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { appUsers, classes, establishments, parentStudentLinks, studentPromotions, students } from "@/db/schema";
import { getSessionActor } from "@/lib/server/auth";
import {
  clientIp,
  ensureRateLimitSchema,
  hashPassword,
  internalErrorResponse,
  loginRateLimiter,
  safeParseJson,
  SENSITIVE_ENDPOINT_LIMIT,
} from "@/lib/server/security";
import { genPassword } from "@/lib/server/auth";
import { acquireAccountLock } from "@/lib/server/account-lock";
import { validateActiveSchoolYearForSchool } from "@/lib/server/academic-year";
import { can, PERMISSIONS, ROLES, roleRank } from "@/lib/server/rbac";

export const dynamic = "force-dynamic";

/**
 * IMPORTATION MASSIVE, PROMOTIONS SCOLAIRES & RAPPORTS.
 *
 * POST /api/students/bulk
 *  import_preview  → lecture, validation, doublons, classes/parents (aucune écriture)
 *  import          → création des comptes (jamais de doublon, jamais d'écrasement)
 *  promote_preview → aperçu des passages avant validation
 *  promote_apply   → application TRANSACTIONNELLE + historique + rapport
 *  promote_undo    → annulation contrôlée (les notes/bulletins ne sont jamais touchés)
 *  promote_history → rapports de promotion antérieurs
 */

type ImportRow = {
  last_name?: string;
  first_name?: string;
  birth_date?: string;
  gender?: string;
  parent_name?: string;
  parent_phone?: string;
  parent_email?: string;
  class_name?: string;
  class_id?: string;
  matricule?: string;
  address?: string;
};

type Decision = { student_id: string; status?: string; to_class_id?: string; note?: string };

const PARENT_ROLE = (ROLES as Record<string, string>).PARENT ?? "PARENT";

/**
 * MÊME règle que la création individuelle (/api/auth/users) :
 * `genPassword()` de `lib/server/auth.ts` — 8 caractères, alphabet
 * cryptographiquement sûr (crypto.randomInt). Aucun mot de passe
 * existant n'est re-haché : seules les créations nouvelles l'utilisent.
 */
const password = genPassword;
const clean = (v: unknown, f = "") => String(v ?? f).trim();

/** Rang de niveau naturel : « 6e A » → 6, « 3e B » → 3, « Tle » → 13. */
function levelRank(name: string | null | undefined): number {
  const n = String(name ?? "").toLowerCase();
  if (/^(tle|terminale)/.test(n)) return 13;
  if (/^2nde|seconde/.test(n)) return 11;
  if (/^1re|premiere|première/.test(n)) return 12;
  const m = /(\d+)/.exec(n);
  if (m) return Number(m[1]);
  return 99;
}

/** Classe strictement supérieure (pas simplement la suivante alphabétiquement). */
function nextClass(list: { id: string; name: string | null }[], currentId: string): string {
  const sorted = [...list].sort((a, b) => levelRank(a.name) - levelRank(b.name) || String(a.name ?? "").localeCompare(String(b.name ?? "")));
  const idx = sorted.findIndex((c) => c.id === currentId);
  if (idx < 0) return "";
  const currentRank = levelRank(sorted[idx].name);
  const up = sorted.slice(idx + 1).find((c) => levelRank(c.name) > currentRank);
  return up ? up.id : "";
}

const key = (v: unknown) => clean(v).toLowerCase();

/* ══════════════════════════════════════════════════════════════════
 *  MATRICE D'ACCÈS PAR MODE — Phase 1C
 *
 *  Un droit général `users.create` ne suffit PLUS à ouvrir tous les
 *  modes : chaque mode déclare SA permission et, pour les opérations
 *  qui créent des comptes, un plancher de rôle.
 *
 *  · écritures de comptes (import, reconcile_*)  → users.create + ADMIN
 *  · promotions de classes (promote_*)           → classes.update
 *  · aperçu d'import (lecture, aucune donnée
 *    personnelle d'autrui renvoyée)              → users.read
 *
 *  Aucun droit n'est ÉLARGI : PARENT et STUDENT ne possèdent ni
 *  `users.read`, ni `users.create`, ni `classes.update` — ils restent
 *  donc exclus de TOUS les modes. TEACHER possède `users.read` et
 *  `users.create` mais ni `classes.update` : il peut prévisualiser un
 *  import, pas créer de compte ni promouvoir (plancher ADMIN).
 * ══════════════════════════════════════════════════════════════════
 */
type ModeAccess = {
  permission: string;
  /** Plancher de rôle exigé (au-delà de la permission). */
  minRole?: string;
  /** true → opération d'écriture (quota plus strict). */
  write: boolean;
};

const MODE_ACCESS: Record<string, ModeAccess> = {
  import_preview:    { permission: PERMISSIONS.USERS_READ, write: false },
  import:            { permission: PERMISSIONS.USERS_CREATE, minRole: ROLES.ADMIN, write: true },
  reconcile_preview: { permission: PERMISSIONS.USERS_CREATE, minRole: ROLES.ADMIN, write: false },
  reconcile_apply:   { permission: PERMISSIONS.USERS_CREATE, minRole: ROLES.ADMIN, write: true },
  promote_preview:   { permission: PERMISSIONS.CLASSES_UPDATE, write: false },
  promote_history:   { permission: PERMISSIONS.CLASSES_UPDATE, write: false },
  promote_apply:     { permission: PERMISSIONS.CLASSES_UPDATE, write: true },
  promote:           { permission: PERMISSIONS.CLASSES_UPDATE, write: true },
  promote_undo:      { permission: PERMISSIONS.CLASSES_UPDATE, write: true },
};

/** Mode absent de la matrice : même garde-fou que l'état initial, puis 400. */
const DEFAULT_ACCESS: ModeAccess = { permission: PERMISSIONS.USERS_CREATE, write: true };

/**
 * Quotas réutilisant l'infrastructure existante `loginRateLimiter`
 * (même magasin PostgreSQL persistant, même type `LimitRule`) :
 *   · lecture  → SENSITIVE_ENDPOINT_LIMIT (60/min/IP), identique aux
 *                routes notifications / audit / settings ;
 *   · écriture → 12/min/IP : un import ou une promotion = 1 appel
 *                d'écriture, la marge reste très large pour un usage
 *                légitime tout en bloquant les boucles déréglées.
 */
const WRITE_ENDPOINT_LIMIT = { limit: 12, windowSec: 60 };

/**
 * Clé de verrou TRANSACTIONNEL PostgreSQL — `pg_advisory_xact_lock(bigint)`.
 *
 * Choix (Phase 1C.1) : verrou advisory global plutôt que verrou de ligne
 * (`SELECT … FOR UPDATE`) ou contrainte SQL :
 *   · « EDUGABON » en hexadécimal — clé stable, dédiée à la réconciliation ;
 *   · `_xact_` → le verrou est libéré automatiquement au COMMIT comme au
 *     ROLLBACK : AUCUN verrou orphelin possible après un échec ;
 *   · une seule réconciliation à la fois à l'échelle de l'application
 *     (opération rare et volontairement sérialisée) ;
 *   · AUCUNE contrainte ni index SQL ajouté (interdit en phase 1C.1) ;
 *   · compatible avec l'architecture Drizzle existante : `tx.execute(sql…)`.
 */
const RECONCILE_LOCK_KEY = 4_544_554_741_424_948; // 0x4544554741424F4E = "EDUGABON"

export async function POST(req: NextRequest) {
  // 0) AUTHENTIFICATION — uniquement la session (aucune permission ici) :
  //    401 si anonyme. Les permissions sont ensuite propres à chaque mode.
  const session = await getSessionActor(req);
  if (!session) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  const body = await safeParseJson<{
    mode?: string;
    rows?: ImportRow[];
    class_id?: string;
    target_class_id?: string;
    batch_id?: string;
    school_id?: string;
    school_year?: string;
    decisions?: Decision[];
    create_accounts?: boolean;
    create_parents?: boolean;
  }>(req);
  if (!body.ok) return body.response;
  const data = body.data ?? {};
  const mode = clean(data.mode, "import");
  // 1) MODE demandé → permission SPÉCIFIQUE (indépendante de tout autre droit).
  const access = MODE_ACCESS[mode] ?? DEFAULT_ACCESS;
  if (!can(session.role, access.permission)) {
    return NextResponse.json(
      { error: `Opération « ${mode} » non autorisée pour votre rôle.` },
      { status: 403 },
    );
  }
  // 2) PLANCHER de rôle (anti-escalade) : la permission seule ne suffit pas
  //    pour les créations de comptes — un enseignant ne crée jamais de compte.
  if (access.minRole && roleRank(session.role) < roleRank(access.minRole)) {
    return NextResponse.json(
      { error: "Opération réservée à l'administration de l'établissement." },
      { status: 403 },
    );
  }

  // 3) Limitation de débit — infrastructure existante (magasin PostgreSQL).
  //    POLITIQUE DIFFÉRENCIÉE (Phase 1C.1) :
  //      · LECTURE  → fail-open : l'indisponibilité du compteur ne doit pas
  //        bloquer une consultation légitime (comportement historique) ;
  //      · ÉCRITURE → FAIL-CLOSED : sans compteur fiable, AUCUNE création ni
  //        modification de compte n'est autorisée → 503 + journalisation
  //        SANS donnée sensible (mode et IP uniquement, jamais de mot de passe).
  const ip = clientIp(req);
  let window: { allowed: boolean; retryAfterSec: number } | undefined;
  try {
    await ensureRateLimitSchema();
    window = await loginRateLimiter.checkEndpoint(
      ip,
      access.write ? "students:bulk:write" : "students:bulk:read",
      access.write ? WRITE_ENDPOINT_LIMIT : SENSITIVE_ENDPOINT_LIMIT,
    );
  } catch (error) {
    if (access.write) {
      console.error("[students/bulk] rate-limit indisponible — écriture refusée (fail-closed)", {
        mode,
        ip,
        reason: (error as Error)?.message ?? "unknown",
      });
      return NextResponse.json(
        { error: "Service de limitation temporairement indisponible. Réessayez dans quelques instants." },
        { status: 503, headers: { "Retry-After": "60" } },
      );
    }
    // Lecture : fail-open documenté.
    window = undefined;
  }
  if (window && !window.allowed) {
    return NextResponse.json(
      { error: "Trop de requêtes. Réessayez plus tard." },
      { status: 429, headers: { "Retry-After": String(window.retryAfterSec ?? 60) } },
    );
  }

  try {
    const now = new Date().toISOString();
    const isSuper = session.role === ROLES.SUPER_ADMIN;
    const actorSchoolId = session.schoolId;
    if (!isSuper && !actorSchoolId) {
      return NextResponse.json({ error: "Aucun établissement rattaché à votre compte." }, { status: 403 });
    }
    const requestedSchoolId = clean(data.school_id);
    if (!isSuper && requestedSchoolId && requestedSchoolId !== actorSchoolId) {
      return NextResponse.json({ error: "Établissement cible non autorisé pour votre compte." }, { status: 403 });
    }

    const requiresSchoolYear =
      mode === "reconcile_apply" || mode === "import" || mode === "promote_apply" || mode === "promote";

    let targetSchoolId: string | null = actorSchoolId;
    let schoolYear = "";
    if (requiresSchoolYear) {
      if (isSuper) {
        targetSchoolId = requestedSchoolId || actorSchoolId || null;
        if (!targetSchoolId) {
          return NextResponse.json(
            { error: "Établissement cible requis pour cette opération." },
            { status: 400 },
          );
        }
        const [estExists] = await db
          .select({ id: establishments.id })
          .from(establishments)
          .where(eq(establishments.id, targetSchoolId))
          .limit(1);
        if (!estExists) {
          return NextResponse.json({ error: "Établissement cible introuvable." }, { status: 400 });
        }
      }
      const yearCheck = await validateActiveSchoolYearForSchool({
        schoolId: targetSchoolId,
        explicitSchoolYear: clean(data.school_year),
      });
      if (!yearCheck.ok) {
        return NextResponse.json({ error: yearCheck.error }, { status: yearCheck.status });
      }
      schoolYear = yearCheck.schoolYear;
    }

    const scopedSchoolId = requiresSchoolYear ? targetSchoolId : actorSchoolId;
    const allClasses = isSuper && !scopedSchoolId
      ? await db.select().from(classes).orderBy(asc(classes.name))
      : await db.select().from(classes).where(eq(classes.school_id, scopedSchoolId as string)).orderBy(asc(classes.name));
    const classById = new Map(allClasses.map((c) => [c.id, c]));
    const classByName = new Map(allClasses.map((c) => [key(c.name), c.id]));

    /* ───────────────────── RÉCONCILIATION DES COMPTES ───────────────────── */
    if (mode === "reconcile_preview" || mode === "reconcile_apply") {
      const orphans = isSuper
        ? await db.select().from(students).where(isNull(students.user_id))
        : await db.select().from(students).where(sql`${students.user_id} IS NULL AND ${students.school_id} = ${actorSchoolId}`);
      const allUsers = await db.select({ id: appUsers.id, login_id: appUsers.login_id, role: appUsers.role, school_id: appUsers.school_id }).from(appUsers);
      const byLogin = new Map(allUsers.map((u) => [key(u.login_id), u]));

      const conflicts: string[] = [];
      const todo: typeof orphans = [];
      for (const st of orphans) {
        const mat = key(st.matricule);
        const existing = mat ? byLogin.get(mat) : undefined;
        if (existing) {
          conflicts.push(`${st.last_name} ${st.first_name} : compte ${existing.login_id} déjà existant (rattachement seul)`);
        } else {
          todo.push(st);
        }
      }

      if (mode === "reconcile_preview") {
        const scopedTotal = (
          isSuper
            ? await db.select({ id: students.id }).from(students)
            : await db.select({ id: students.id }).from(students).where(eq(students.school_id, actorSchoolId as string))
        ).length;
        return NextResponse.json({
          ok: true,
          mode: "preview",
          students_total: scopedTotal,
          with_account: scopedTotal - orphans.length,
          without_account: orphans.length,
          to_create: todo.length,
          to_relink: conflicts.length,
          conflicts,
          sample: todo.slice(0, 10).map((s) => ({ id: s.id, name: `${s.last_name} ${s.first_name}`, login: s.matricule })),
        });
      }

      const created: Array<{ login: string; password: string; student: string }> = [];
      const relinked: string[] = [];

      await db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(${RECONCILE_LOCK_KEY})`);

        const orphansTx = await tx
          .select()
          .from(students)
          .where(and(isNull(students.user_id), eq(students.school_id, targetSchoolId as string)));
        const allUsersTx = await tx
          .select({ id: appUsers.id, login_id: appUsers.login_id, role: appUsers.role, school_id: appUsers.school_id })
          .from(appUsers);
        const byLoginTx = new Map(allUsersTx.map((u) => [key(u.login_id), u]));

        const nowIso = new Date().toISOString();
        let seq = 0;

        for (const st of orphansTx) {
          const mat = key(st.matricule);
          const existing = mat ? byLoginTx.get(mat) : undefined;
          const targetSchoolIdForRow = st.school_id ?? targetSchoolId ?? null;

          if (existing) {
            if (existing.school_id && existing.school_id !== targetSchoolId) {
              continue;
            }
            await tx.update(students).set({ user_id: existing.id }).where(eq(students.id, st.id));
            relinked.push(`${st.last_name} ${st.first_name} → ${existing.login_id}`);
            continue;
          }

          seq += 1;
          const login = st.matricule || `EDU-${schoolYear.slice(0, 4)}-${String(seq).padStart(4, "0")}`;
          const pwd = password();
          const userId = `usr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
          const fullName = `${st.last_name} ${st.first_name}`.trim();

          await tx.insert(appUsers).values({
            id: userId,
            login_id: login,
            password_hash: await hashPassword(pwd),
            full_name: fullName,
            email: null,
            role: ROLES.STUDENT,
            status: "ACTIVE",
            school_id: targetSchoolIdForRow,
            created_at: nowIso,
            updated_at: nowIso,
          });
          await tx.update(students).set({ user_id: userId }).where(eq(students.id, st.id));

          byLoginTx.set(key(login), { id: userId, login_id: login, role: ROLES.STUDENT, school_id: targetSchoolIdForRow });
          created.push({ login, password: pwd, student: fullName });
        }
      });

      return NextResponse.json({
        ok: true,
        mode: "apply",
        created,
        relinked,
        created_count: created.length,
        relinked_count: relinked.length,
      });
    }

    /* ───────────────────── APERÇU D'IMPORT ───────────────────── */
    if (mode === "import_preview") {
      const rows = Array.isArray(data.rows) ? data.rows : [];
      if (!rows.length) return NextResponse.json({ error: "Aucune ligne à analyser." }, { status: 400 });

      const existingStudents = isSuper
        ? await db
            .select({ id: students.id, first_name: students.first_name, last_name: students.last_name, birth_date: students.birth_date, matricule: students.matricule })
            .from(students)
        : await db
            .select({ id: students.id, first_name: students.first_name, last_name: students.last_name, birth_date: students.birth_date, matricule: students.matricule })
            .from(students)
            .where(eq(students.school_id, actorSchoolId as string));
      const seen = new Set(existingStudents.map((s) => `${key(s.last_name)}|${key(s.first_name)}|${key(s.birth_date)}`));
      const matricules = new Set(existingStudents.map((s) => key(s.matricule)));

      const preview = rows.map((row, i) => {
        const lastName = clean(row.last_name);
        const firstName = clean(row.first_name);
        const dupKey = `${key(lastName)}|${key(firstName)}|${key(row.birth_date)}`;
        const className = clean(row.class_name);
        let status: "CREATE" | "DUPLICATE" | "INVALID" = "CREATE";
        let reason = "";
        if (!lastName || !firstName) {
          status = "INVALID";
          reason = "Nom ou prénom manquant";
        } else if (seen.has(dupKey)) {
          status = "DUPLICATE";
          reason = "Élève déjà inscrit (même nom et date de naissance)";
        } else if (row.matricule && matricules.has(key(row.matricule))) {
          status = "DUPLICATE";
          reason = "Matricule déjà attribué";
        }
        const classKnown = !className || classByName.has(key(className));
        return {
          index: i + 1,
          last_name: lastName,
          first_name: firstName,
          birth_date: clean(row.birth_date),
          class_name: className,
          status,
          reason: reason || (classKnown ? "" : `Classe « ${className} » sera créée`),
          class_to_create: Boolean(className && !classKnown),
          parent_account: Boolean(clean(row.parent_phone)) ? "réutilisé ou créé" : "aucun téléphone",
        };
      });

      const summary = {
        total: preview.length,
        create: preview.filter((r) => r.status === "CREATE").length,
        duplicate: preview.filter((r) => r.status === "DUPLICATE").length,
        invalid: preview.filter((r) => r.status === "INVALID").length,
        new_classes: preview.filter((r) => r.class_to_create).length,
      };
      return NextResponse.json({ ok: true, rows: preview, summary });
    }

    /* ───────────────────── IMPORT ───────────────────── */
    if (mode === "import") {
      const rows = Array.isArray(data.rows) ? data.rows : [];
      if (!rows.length) return NextResponse.json({ error: "Aucune ligne à importer." }, { status: 400 });
      if (rows.length > 500) return NextResponse.json({ error: "500 lignes maximum par import." }, { status: 413 });

      const createAccounts = data.create_accounts !== false;
      const createParents = data.create_parents !== false;

      const createdClasses: string[] = [];
      const studentAccounts: Array<{ login: string; password: string; student: string }> = [];
      const parentAccounts: Array<{ login: string; password: string; student: string }> = [];
      const errors: string[] = [];
      const skipped: Array<{ line: number; reason: string }> = [];
      let imported = 0;

      await db.transaction(async (tx) => {
        // VERROU COMMUN (Phase 1C.2) : sélection des doublons ET création
        // sous le même verrou que /api/auth/users et la réconciliation —
        // un import ne peut plus produire un login_id déjà attribué.
        await acquireAccountLock(tx);

        const existingStudents = await tx
          .select({ id: students.id, first_name: students.first_name, last_name: students.last_name, birth_date: students.birth_date })
          .from(students)
          .where(eq(students.school_id, targetSchoolId as string));
        const seen = new Set(existingStudents.map((s) => `${key(s.last_name)}|${key(s.first_name)}|${key(s.birth_date)}`));

        const existingUsers = await tx.select({ id: appUsers.id, login_id: appUsers.login_id, school_id: appUsers.school_id }).from(appUsers);
        const userByLogin = new Map(existingUsers.map((u) => [key(u.login_id), u]));


        for (let i = 0; i < rows.length; i += 1) {
          const row = rows[i] ?? {};
          const lastName = clean(row.last_name);
          const firstName = clean(row.first_name);
          if (!lastName || !firstName) {
            errors.push(`Ligne ${i + 1} : nom ou prénom manquant.`);
            continue;
          }
          const dupKey = `${key(lastName)}|${key(firstName)}|${key(row.birth_date)}`;
          if (seen.has(dupKey)) {
            skipped.push({ line: i + 1, reason: `${lastName} ${firstName} déjà inscrit(e)` });
            continue;
          }

          let classId = clean(row.class_id);
          if (classId && !classById.has(classId)) {
            errors.push(`Ligne ${i + 1} : classe hors de votre établissement.`);
            continue;
          }
          const className = clean(row.class_name);
          if (!classId && className) {
            classId = classByName.get(key(className)) ?? "";
            if (!classId) {
              classId = `cls-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}-${i}`;
              await tx.insert(classes).values({
                id: classId,
                name: className,
                level: className,
                school_year: schoolYear,
                school_id: targetSchoolId,
                capacity: 40,
                created_at: now,
              });
              classByName.set(key(className), classId);
              createdClasses.push(className);
            }
          }

          const matricule = clean(row.matricule) || `EDU-${schoolYear.slice(0, 4)}-${String(existingStudents.length + imported + 1).padStart(4, "0")}`;
          const fullName = `${lastName} ${firstName}`.trim();
          const studentId = `stu-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}-${i}`;

          let userId: string | null = null;
          if (createAccounts) {
            const login = key(matricule);
            const already = userByLogin.get(login);
            if (already) {
              if (already.school_id && already.school_id !== targetSchoolId) {
                errors.push(`Ligne ${i + 1} : identifiant ${matricule} déjà utilisé dans un autre établissement.`);
                continue;
              }
              userId = already.id;
            } else {
              const pwd = password();
              userId = `usr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}-${i}`;
              await tx.insert(appUsers).values({
                id: userId, login_id: matricule, password_hash: await hashPassword(pwd),
                full_name: fullName, email: null, role: ROLES.STUDENT, status: "ACTIVE",
                school_id: targetSchoolId, created_at: now, updated_at: now,
              });
              userByLogin.set(login, { id: userId, login_id: matricule, school_id: targetSchoolId });
              studentAccounts.push({ login: matricule, password: pwd, student: fullName });
            }
          }

          await tx.insert(students).values({
            id: studentId, first_name: firstName, last_name: lastName,
            birth_date: clean(row.birth_date) || null, gender: clean(row.gender) || null,
            matricule, class_id: classId || null, user_id: userId, school_id: targetSchoolId,
            parent_name: clean(row.parent_name) || null, parent_phone: clean(row.parent_phone) || null,
            parent_email: clean(row.parent_email) || null, address: clean(row.address) || null,
            school_year: schoolYear, status: "actif", created_at: now,
          });
          seen.add(dupKey);
          imported += 1;

          const parentPhone = clean(row.parent_phone);
          const parentName = clean(row.parent_name);
          if (createParents && (parentPhone || parentName)) {
            const login = parentPhone ? `P-${parentPhone}` : `P-${matricule}`;
            const existingParent = userByLogin.get(key(login)) ?? null;
            let parentId = existingParent?.id ?? null;
            if (existingParent && existingParent.school_id && existingParent.school_id !== targetSchoolId) {
              errors.push(`Ligne ${i + 1} : compte parent ${login} rattaché à un autre établissement.`);
              continue;
            }
            if (!parentId) {
              const pwd = password();
              parentId = `usr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}-p${i}`;
              await tx.insert(appUsers).values({
                id: parentId, login_id: login, password_hash: await hashPassword(pwd),
                full_name: parentName || `Parent de ${firstName}`, email: clean(row.parent_email) || null,
                role: PARENT_ROLE, status: "ACTIVE", school_id: targetSchoolId, created_at: now, updated_at: now,
              });
              userByLogin.set(key(login), { id: parentId, login_id: login, school_id: targetSchoolId });
              parentAccounts.push({ login, password: pwd, student: fullName });
            }
            await tx.insert(parentStudentLinks).values({
              id: `lnk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}-${i}`,
              parent_user_id: parentId, student_id: studentId, school_id: targetSchoolId, created_at: now,
            });
          }
        }

      });

      return NextResponse.json({
        ok: true, imported, skipped, errors, created_classes: createdClasses,
        student_accounts: studentAccounts, parent_accounts: parentAccounts,
        report: { total: rows.length, imported, skipped: skipped.length, rejected: errors.length, classes_created: createdClasses.length, student_accounts: studentAccounts.length, parent_accounts: parentAccounts.length },
      });
    }

    /* ───────────────────── APERÇU DE PROMOTION ───────────────────── */
    if (mode === "promote_preview") {
      const from = clean(data.class_id);
      if (!from) return NextResponse.json({ error: "Classe de départ requise." }, { status: 400 });
      if (!classById.has(from)) return NextResponse.json({ error: "Accès refusé : classe hors de votre établissement." }, { status: 403 });
      let to = clean(data.target_class_id);
      if (to && !classById.has(to)) return NextResponse.json({ error: "Accès refusé : classe cible hors de votre établissement." }, { status: 403 });
      if (!to) to = nextClass(allClasses, from);
      const rows = await db
        .select({ id: students.id, first_name: students.first_name, last_name: students.last_name, matricule: students.matricule, status: students.status })
        .from(students)
        .where(eq(students.class_id, from));
      return NextResponse.json({
        ok: true,
        from: classById.get(from)?.name ?? from,
        to: to ? classById.get(to)?.name ?? to : null,
        to_id: to || null,
        rows: rows.map((r) => ({ student_id: r.id, name: `${r.last_name} ${r.first_name}`, matricule: r.matricule, status: r.status, proposed: "ADMISS" })),
        summary: { total: rows.length, admis: rows.length, redoublants: 0, transferes: 0, sortis: 0 },
      });
    }

    /* ───────────────────── HISTORIQUE DES PROMOTIONS ───────────────────── */
    if (mode === "promote_history") {
      const rows = isSuper
        ? await db.select().from(studentPromotions).orderBy(asc(studentPromotions.created_at)).limit(300)
        : await db
            .select()
            .from(studentPromotions)
            .where(eq(studentPromotions.school_id, actorSchoolId as string))
            .orderBy(asc(studentPromotions.created_at))
            .limit(300);
      const batches = new Map<string, { batch_id: string; created_at: string | null; counts: Record<string, number>; undone: boolean }>();
      rows.forEach((r) => {
        const id = clean(r.batch_id, "sans-lot");
        const b = batches.get(id) ?? { batch_id: id, created_at: r.created_at, counts: {}, undone: true };
        b.counts[r.status] = (b.counts[r.status] ?? 0) + 1;
        if (!r.undone_at) b.undone = false;
        batches.set(id, b);
      });
      return NextResponse.json({ ok: true, rows: [...batches.values()].reverse().slice(0, 30) });
    }

    /* ───────────────────── ANNULATION CONTRÔLÉE ───────────────────── */
    if (mode === "promote_undo") {
      const batchId = clean(data.batch_id);
      if (!batchId) return NextResponse.json({ error: "Lot de promotion requis." }, { status: 400 });
      const history = await db.select().from(studentPromotions).where(eq(studentPromotions.batch_id, batchId));
      if (!history.length) return NextResponse.json({ error: "Lot introuvable." }, { status: 404 });
      if (!isSuper && history.some((h) => h.school_id !== actorSchoolId)) {
        return NextResponse.json({ error: "Accès refusé : lot hors de votre établissement." }, { status: 403 });
      }
      if (history.every((h) => h.undone_at)) return NextResponse.json({ error: "Lot déjà annulé." }, { status: 409 });

      let restored = 0;
      await db.transaction(async (tx) => {
        for (const h of history) {
          if (h.undone_at) continue;
          const prevStatus = /prev:([a-z]+)/.exec(h.note ?? "")?.[1] ?? "actif";
          await tx
            .update(students)
            .set({ class_id: h.from_class_id, status: prevStatus })
            .where(eq(students.id, h.student_id));
          await tx
            .update(studentPromotions)
            .set({ status: "ANNULE", undone_at: now, note: `${h.note ?? ""} | annulé`.trim() })
            .where(eq(studentPromotions.id, h.id));
          restored += 1;
        }
      });
      return NextResponse.json({ ok: true, restored, batch_id: batchId });
    }

    /* ───────────────────── APPLICATION TRANSACTIONNELLE ───────────────────── */
    if (mode === "promote_apply" || mode === "promote") {
      const decisions: Decision[] =
        mode === "promote_apply"
          ? Array.isArray(data.decisions) ? data.decisions : []
          : await (async () => {
              const from = clean(data.class_id);
              if (!from || !classById.has(from)) return [];
              const rows = await db.select({ id: students.id }).from(students).where(eq(students.class_id, from));
              let to = clean(data.target_class_id);
              if (to && !classById.has(to)) return [];
              if (!to) to = nextClass(allClasses, from);
              return rows.map((r) => ({ student_id: r.id, status: "ADMIS", to_class_id: to }));
            })();

      if (!decisions.length) return NextResponse.json({ error: "Aucun élève à promouvoir." }, { status: 400 });

      const batchId = clean(data.batch_id) || `pr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const report: Record<string, number> = { ADMIS: 0, REDOUBLANT: 0, TRANSFERE: 0, SORTI: 0, ERREUR: 0 };
      const touched: string[] = [];

      await db.transaction(async (tx) => {
        for (const d of decisions) {
          const studentId = clean(d.student_id);
          const status = clean(d.status, "ADMIS").toUpperCase();
          const rows = await tx.select().from(students).where(eq(students.id, studentId)).limit(1);
          const student = rows[0];
          if (!student || student.school_id !== targetSchoolId) { report.ERREUR += 1; continue; }

          const prev = clean(student.status, "actif");
          const fromClass = student.class_id ?? null;
          const toClass = clean(d.to_class_id) || null;
          if (toClass && !classById.has(toClass)) { report.ERREUR += 1; continue; }

          // Année d'origine fiable : jamais recopiée automatiquement depuis schoolYear.
          let previousSchoolYear: string | null = null;
          const studentYear = clean(student.school_year);
          if (studentYear && studentYear !== schoolYear) {
            previousSchoolYear = studentYear;
          } else {
            const prevPromo = await tx
              .select({ school_year: studentPromotions.school_year })
              .from(studentPromotions)
              .where(
                and(
                  eq(studentPromotions.student_id, studentId),
                  isNull(studentPromotions.undone_at),
                  ne(studentPromotions.status, "ANNULE"),
                ),
              )
              .orderBy(desc(studentPromotions.created_at))
              .limit(5);
            const distinct = prevPromo
              .map((p) => clean(p.school_year))
              .find((y) => y && y !== schoolYear);
            previousSchoolYear = distinct ?? null;
          }

          if (status === "ADMIS" && toClass) {
            await tx.update(students).set({ class_id: toClass }).where(eq(students.id, studentId));
          } else if (status === "TRANSFERE") {
            await tx.update(students).set({ class_id: null, status: "transfere" }).where(eq(students.id, studentId));
          } else if (status === "SORTI") {
            await tx.update(students).set({ class_id: null, status: "diplome" }).where(eq(students.id, studentId));
          }

          await tx.insert(studentPromotions).values({
            id: `prm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
            student_id: studentId,
            from_class_id: fromClass,
            to_class_id: status === "ADMIS" ? toClass : fromClass,
            status,
            school_year: schoolYear,
            previous_school_year: previousSchoolYear,
            note: `${clean(d.note)} prev:${prev}`.trim(),
            batch_id: batchId,
            school_id: student.school_id ?? targetSchoolId,
            created_by: session.userId,
            created_at: now,
            undone_at: null,
          });
          report[status] = (report[status] ?? 0) + 1;
          touched.push(studentId);
        }
      });

      return NextResponse.json({
        ok: true, batch_id: batchId, report, moved: report.ADMIS ?? 0, touched: touched.length,
        from: data.class_id ? classById.get(clean(data.class_id))?.name : undefined,
        to: data.target_class_id ? classById.get(clean(data.target_class_id))?.name : undefined,
      });
    }

    return NextResponse.json({ error: "Mode inconnu." }, { status: 400 });
  } catch (error) {
    return internalErrorResponse(error);
  }
}

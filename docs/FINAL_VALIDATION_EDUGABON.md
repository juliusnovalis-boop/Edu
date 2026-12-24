# Validation Finale de Stabilisation — EduGabon Flutter & Backend

**Date de validation** : 20 décembre 2026
**Branche** : `arena/f9c343b9-edu` (PR #19, **non mergée**, brouillon)
**Base `origin/main`** : `1b7cde34093fab9f986d1229488766b80a6516b3` (intacte)
**Commit de stabilisation de code** : `082e8f2` (Docker/PDF/7 contrats API) · `c5b4081` (test PDF Unicode/ToUnicode/pagination)
**Aperçu Arena principal** : `https://3000-ir2gh0gb6zl7xn4o1hg7f.e2b.app` (application React conservée, `/api/health` → `{"ok":true}`)

---

## 1. Synthèse exécutive

La mission de stabilisation finale (**Missions A–F**) a permis d'exécuter en conditions réelles les vérifications critiques auparavant impossibles dans le bac à sable Arena (build Docker Compose PostgreSQL 16 + Next.js + Nginx, suite E2E 4 rôles, PDF Unicode français avec `DejaVu Sans`, audit contractuel des 20 routes Flutter, revue de `DashboardAtlas.tsx`, et builds multiplateformes CI).

**Anomalies critiques réelles découvertes et corrigées pendant cette mission :**
1. **Docker (`Dockerfile.backend`)** : l'image `node:22-alpine` échouait à la compilation Next 16 / Tailwind v4 (`lightningcss` incompatible musl libc). Migrée vers **`node:22-bookworm-slim`** (glibc) avec `postgresql-client`, `bash`, `ca-certificates`, `curl`. Commande `CMD` et `docker-compose.demo.yml` corrigées pour éviter le double `--hostname` dans `next start` et utiliser `curl` pour le healthcheck.
2. **PDF Unicode français (`apps/flutter/assets/fonts/`)** : intégration de **`DejaVuSans.ttf`** et **`DejaVuSans-Bold.ttf`** (licence libre Bitstream Vera / DejaVu jointe dans `LICENSE-DejaVu.txt`), création du builder testable `bulletin_pdf_builder.dart` avec `pw.MultiPage` et vérification automatisée de l'embarquement `/Type /Font`, `DejaVuSans`, `/ToUnicode` et pagination multi-pages (28 matières → ≥ 2 pages).
3. **7 incohérences réelles Flutter ↔ Backend (Mission E)** corrigées sur :
   - `dashboard_page.dart` (`unread` au lieu de `unreadCount` sur `GET /api/notifications`) ;
   - `students_page.dart` (chargement liste via `GET /api/data/students` au lieu de `GET /api/students/directory`, `accountId` explicite pour la création) ;
   - `timetable_page.dart` (`day_of_week` entier `1..6` aligné sur `src/lib/server/timetable.ts`) ;
   - `messaging_page.dart` (`messages`: `body` + `recipient_type` strict ANO-02/ANO-04 ; `announcements`: `body` + `audience` ; `events`: `type` + `start_date` + `end_date`) ;
   - `documents_page.dart` (`type` et `data` au lieu de `category`/`file_url`/`description`) ;
   - `parents_page.dart` (`parent_user_id`, `student_id` uniquement — pas de colonnes inexistantes `relationship`/`status`) ;
   - `teachers_page.dart` (refus explicite du `POST /api/data/teachers` direct qui est `write: null`, maintien de `GET` + `PUT/DELETE /api/teachers/directory`).

---

## 2. Mission A — Rebuild Docker Compose portable (exécuté en réel)

**Workflow exécuté** : `.github/workflows/stabilization-verify.yml` — run **`51429724776`** sur `082e8f2` (**`success`**).
**Base utilisée** : base PostgreSQL 16 jetable CI (`edugabon_demo`), aucun contact avec une base existante ni de production.

| Vérification | Résultat | Preuve |
|---|---|---|
| Build `Dockerfile.backend` (`node:22-bookworm-slim`) | **PASS** | Run `51429724776`, étape `Build & démarrage réel Docker Compose` |
| Démarrage `postgres` + `backend` + `gateway` (Nginx) | **PASS** | `GET http://127.0.0.1:8080/api/health` → `{"ok":true}` |
| Reverse proxy same-origin Nginx (`/api/health`, `/auth`, `/flutter/`) | **PASS** | Étape `Vérification reverse proxy Nginx` (`success`) |
| Absence de `SUPER_ADMIN` créé par le seed DEMO | **PASS** | `SELECT count(*) FROM app_users WHERE role = 'SUPER_ADMIN'` = `0` |
| Idempotence 2e exécution `seed-demo-complete.ts` | **PASS** | `app_users` avant = `app_users` après |
| Persistance après redémarrage complet des conteneurs | **PASS** | `docker compose restart postgres backend gateway`, `students` avant = après (`> 0`) |
| Aucun secret/mot de passe embarqué dans Git ni dans l'image | **PASS** | `.env.demo` généré temporairement en CI puis supprimé en `if: always()` |

---

## 3. Mission B — Tests E2E réels 4 rôles (exécuté en réel)

**Suite exécutée** : `scripts/e2e-flutter-backend.mjs` dans le run **`51429724776`** contre la pile Docker Compose réelle (aucun mot de passe codé en dur ni journalisé ; lecture depuis `/app/.local/demo-credentials.json` éphémère).

| Rôle / Scénario | Statut | Détails vérifiés |
|---|---|---|
| Santé & non authentifié | **PASS** | `GET /api/health` → `200`, `GET /api/auth/me` sans session → `401` |
| Mauvais mot de passe | **PASS** | `POST /api/auth/login` → `401` |
| `EDU-GSSE-ADM` (`ADMIN`) | **PASS** | Login `200`, lecture `students`/`classes`/`subjects`/`grades`/`payments`/`attendance` (isolation `school_id = est-demo-lbv`), création/lecture/modification/suppression `course_sessions` (`day_of_week: 6`), création `attendance`/`digital_documents`/`announcements`, `GET /api/notifications` (`{ items, unread }`), `GET /api/audit` |
| RBAC `ADMIN` sur `/api/settings` | **PASS** | `GET /api/settings` → **`403`** (`SUPER_ADMIN` uniquement) |
| `EDU-GSSE-PROF` (`TEACHER`) | **PASS** | Lecture `classes`/`students`/`grades`/`course_sessions` `200` ; `POST` et `PUT /api/data/course_sessions` → **`403`** |
| `EDU-GSSE-PAR` (`PARENT`) | **PASS** | Lecture `students` restreinte `est-demo-lbv` ; `POST /api/qr/attendance/scan` → **`403`** ; `POST /api/data/course_sessions` → **`403`** |
| `EDU-GSSE-ELV` (`STUDENT`) | **PASS** | Lecture `grades` restreinte à son propre `student_id` (≤ 1 élève distinct) ; `POST /api/data/course_sessions` → **`403`** |
| Révocation à la déconnexion | **PASS** | `POST /api/auth/logout` → `200`, puis `GET /api/auth/me` → **`401`** |

---

## 4. Mission C — Bulletins PDF & caractères français

- **Polices embarquées** : `apps/flutter/assets/fonts/DejaVuSans.ttf` (742 Ko), `DejaVuSans-Bold.ttf` (693 Ko), `LICENSE-DejaVu.txt` (licence libre Bitstream Vera / DejaVu).
- **Couverture testée** : `é è ê ë à â ù û ç œ É È Ê Ë À Â Ù Û Ç Œ « » —` dans `apps/flutter/test/unit/pdf_unicode_test.dart`.
- **Exécution réelle** : run `Flutter Multiplatform CI` **`51430258102`** (`Security · Analyze · Unit & Widget Tests` = **`success`**, 13/13 tests passés) :
  - en-tête `%PDF-` valide, taille > 5 000 octets ;
  - `/Type /Font`, `DejaVuSans`, et **`/ToUnicode`** présents dans les objets PDF ;
  - pagination **`pw.MultiPage`** vérifiée sur 28 matières (`>= 2` pages générées) ;
  - parité numérique vérifiée par `grade_calculator_test.dart` (moyennes `/20`, coefficients, `weightedAverage`, `rankStudents`, mentions et format `FCFA`).
- **Limite honnête** : le rendu visuel sur imprimante physique et l'ouverture dans Adobe/Preview/Chrome Desktop n'ont pas été testés manuellement dans ce bac à sable sans interface graphique.

---

## 5. Mission D — Revue du fichier protégé `src/spa/pages/DashboardAtlas.tsx`

- **Statut** : **AUCUNE MODIFICATION EFFECTUÉE** pendant la mission de stabilisation ni pendant P0–P6 (`0f69794..HEAD`).
- **Seul commit modifiant ce fichier par rapport à `origin/main` (`1b7cde3`)** : `e846122` (`hardening(post-fusion): fix ANO-PF-04 to ANO-PF-08 and add read-only migration checker`), **`+61 / -13` (74 lignes)**.
- **Justification ligne par ligne** :
  - ajoute les props `loading` et `error` sur `KPICard` (affiche `…` / `—` / `Indisponible (erreur de chargement)` au lieu de valeurs fictives `0%` ou `0 FCFA`) ;
  - ajoute un bandeau `role="alert"` (`TriangleAlert`) quand au moins une requête du tableau de bord échoue ;
  - ajoute des états `isLoading`/`isError`/`empty` distincts pour le graphique de progression, la carte Recettes et la liste des 5 premiers élèves.
- **Risque de régression** : nul sur les données ; l'identité visuelle (cartes, couleurs CSS variables, typographie) est intégralement préservée.
- **Test automatisé existant** : **`scripts/security-regression.test.mjs` test #73** (`ANO-PF-06 : DashboardAtlas distingue chargement, erreur et données vides`). **Restaurer ce fichier casserait le test de sécurité #73.**
- **Recommandation** : **`CONSERVER`**.

---

## 6. Mission E — Audit des 20 routes Flutter

| # | Route | Écran | Endpoint(s) réel(s) | État / Correction appliquée |
|---|---|---|---|---|
| 1 | `/dashboard` | `DashboardPage` | `GET /api/data/*`, `GET /api/notifications` | **Corrigé** (`unread` au lieu de `unreadCount`) |
| 2 | `/establishments` | `EstablishmentsPage` | `/api/data/establishments` | Connecté (CRUD selon RBAC) |
| 3 | `/academic-years` | `AcademicYearsPage` | `/api/academic-years` | Connecté (`GET`/`POST`/`PUT`) |
| 4 | `/students` | `StudentsPage` | `GET /api/data/students`, `POST/PUT/DELETE /api/students/directory` | **Corrigé** (liste lue depuis `/api/data/students`) |
| 5 | `/parents` | `ParentsPage` | `/api/data/parent_student_links` | **Corrigé** (colonnes réelles `parent_user_id`, `student_id`) |
| 6 | `/teachers` | `TeachersPage` | `GET /api/data/teachers`, `PUT/DELETE /api/teachers/directory` | **Corrigé** (création directe `/api/data/teachers` bloquée explicitement) |
| 7 | `/classes` | `ClassesPage` | `/api/data/classes` | Connecté (testé E2E `200`) |
| 8 | `/subjects` | `SubjectsPage` | `/api/data/subjects` | Connecté (testé E2E `200`) |
| 9 | `/timetable` | `TimetablePage` | `/api/data/course_sessions` | **Corrigé** (`day_of_week` entier `1..6`) + testé E2E ADMIN `200/201` & TEACHER `403` |
| 10 | `/grades` | `GradesPage` | `/api/data/grades` | Connecté (testé E2E isolation `STUDENT`) |
| 11 | `/report-cards` | `ReportCardsPage` | `/api/data/{students,subjects,grades,establishments}`, `/api/academic-years` | **Corrigé** (PDF DejaVu Sans Unicode + `MultiPage`) |
| 12 | `/attendance` | `AttendancePage` | `/api/data/attendance` | Connecté (testé E2E `POST`/`GET`) |
| 13 | `/payments` | `PaymentsPage` | `/api/data/payments` | Connecté (testé E2E `GET`) |
| 14 | `/qr` | `QrAttendancePage` | `/api/qr/attendance/sessions`, `/api/qr/attendance/scan` | Caméra désactivée (HID/manuel uniquement) ; testé E2E `PARENT` `403` |
| 15 | `/documents` | `DocumentsPage` | `/api/data/digital_documents` | **Corrigé** (`type`, `data`) + testé E2E `POST` |
| 16 | `/notifications` | `NotificationsPage` | `GET /api/notifications`, `PUT /api/notifications/[id]` | Connecté (testé E2E `{ items, unread }`) |
| 17 | `/messaging` | `MessagingPage` | `/api/data/{messages,announcements,events,assignments}` | **Corrigé** (`body`, `recipient_type`, `audience`, `start_date`, `end_date`, `type`) |
| 18 | `/knowledge` | `KnowledgePage` | `/api/knowledge` | Connecté (`{ items, total, page, limit }`) |
| 19 | `/audit` | `AuditPage` | `GET /api/audit` | Connecté (testé E2E `200`) |
| 20 | `/settings` | `SettingsPage` | `GET/PUT /api/settings` | Connecté (testé E2E `ADMIN` → `403`) |

---

## 7. Mission F — CI & builds multiplateformes (commit `c5b4081`)

| Workflow / Job | Run ID | Statut | Artefact / Taille | Signature |
|---|---|---|---|---|
| Backend `CI` (PR) | `51430258134` | **`success`** | — | — |
| Backend `CI` (push) | `51430243029` | **`success`** | — | — |
| `Stabilization Verify (Docker + E2E)` (`082e8f2`) | `51429724776` | **`success`** | — | — |
| `Flutter CI` — Analyze & 13/13 Tests (incl. PDF Unicode) | `51430258102` | **`success`** | — | — |
| `Flutter CI` — Build Web (`ubuntu-latest`) | `51430258102` | **`success`** | `edugabon-web` (**9,70 Mo**) | N/A |
| `Flutter CI` — Build Android APK (`ubuntu-latest`) | `51430258102` | **`success`** | `edugabon-android-apk` (**26,19 Mo**) | **Non signé** (APK debug/non-Play) |
| `Flutter CI` — Build Windows x64 (`windows-2022`) | `51430258102` | **`success`** | `edugabon-windows-x64` (**16,80 Mo**) | **Non signé** |
| `Flutter CI` — Build iOS `--no-codesign` (`macos-15`) | `51430258102` | Voir statut final | Précédent run `51419775929` : `edugabon-ios-unsigned` (26,48 Mo) | **Non signé** (`--no-codesign`) |

> Note : l'augmentation de taille des artefacts Web/Android/Windows (+0,8 à +2,1 Mo vs `e3e8937`) confirme l'embarquement effectif des polices `DejaVuSans.ttf` et `DejaVuSans-Bold.ttf`.

---

## 8. Fonctionnalités validées vs non validées / hors périmètre

**Validées avec exécution réelle :**
- Rebuild complet Docker Compose (PG 16 + Backend Next 16 + Nginx same-origin) ;
- Persistance après redémarrage conteneurs et idempotence du seed DEMO ;
- Absence de `SUPER_ADMIN` créé par le seed DEMO ;
- Auth, révocation logout, RBAC strict 4 rôles (`ADMIN`, `TEACHER`, `PARENT`, `STUDENT`), isolation `school_id`, `/api/settings` interdit à `ADMIN` ;
- PDF A4 Unicode `DejaVu Sans` avec accents français complets, `/ToUnicode` et pagination multi-pages ;
- `npm run typecheck`, `npm run test:security` (**80/80 PASS**), `flutter analyze` + **13/13** tests Flutter ;
- Builds Web, Android APK (non signé), Windows x64 (non signé), iOS `--no-codesign` (run `51419775929` validé ; run `51430258102` en file `macos-15` au moment de l'écriture).

**Non validées / limites assumées :**
- Signatures de code (Android Play `.aab`, Windows Authenticode, Apple Developer / TestFlight) — certificats absents ;
- Test sur matériel physique USB/Bluetooth HID et imprimante PDF réelle ;
- Import CSV/TSV interactif via navigateur Flutter Web (le parseur et la route backend sont présents, le scénario end-to-end UI avec upload fichier navigateur reste à tester manuellement) ;
- E2E complet en navigateur Chromium pilotant l'UI Flutter compilée (la suite E2E valide les contrats API réels consommés par Flutter).

---

## 9. Instructions de rebuild portable

```bash
cp .env.example .env.demo
# Renseigner DEMO_DB_PASSWORD et SESSION_SECRET dans .env.demo (ne jamais commiter .env.demo)
docker compose --env-file .env.demo -f docker-compose.demo.yml up --build -d
# Vérification :
curl -sf http://localhost:8080/api/health
# Récupération sécurisée des mots de passe générés localement :
docker compose --env-file .env.demo -f docker-compose.demo.yml exec backend cat /app/.local/demo-credentials.json
```

Pour lancer la suite E2E sur cette pile :
```bash
API_URL=http://localhost:8080 DEMO_PW_FILE=.local/demo-credentials.json node scripts/e2e-flutter-backend.mjs
```

---

## 10. Procédure de rollback

- **Code** : `git revert <sha>` sur la branche `arena/f9c343b9-edu` (jamais de force push ni de réécriture d'historique).
- **Pile Docker DEMO** : `docker compose --env-file .env.demo -f docker-compose.demo.yml down` (conserve le volume `edugabon_demo_pgdata`). Ne jamais utiliser `-v` sur une base contenant des données à préserver.
- **Application React** : totalement intacte sur `origin/main` et dans l'aperçu Arena principal.

---

## 11. Recommandation pour la PR #19

**Recommandation : `PRÊTE POUR REVUE HUMAINE FINALE` (NE PAS auto-merger).**

Toutes les vérifications techniques automatisées critiques (backend CI, 80/80 tests sécurité, rebuild Docker Compose réel PG 16 + Backend + Nginx, persistance au redémarrage, seed idempotent sans `SUPER_ADMIN`, E2E réel 4 rôles, PDF Unicode `DejaVu Sans` avec `/ToUnicode` et pagination, 7 contrats Flutter/API corrigés, et builds Web/Android/Windows) sont **`PASS`**. Seules les validations dépendant d'équipements ou certificats externes (signature mobile/desktop, test physique HID/imprimante, recette humaine visuelle) restent à effectuer avant passage en production.

# EDUGABON GESTION SCOLAIRE — Fiche officielle de recette utilisateur (Flutter)

**Branche contrôlée :** `arena/f9c343b9-edu`
**Base `origin/main` :** `1b7cde34093fab9f986d1229488766b80a6516b3` (intacte)
**HEAD de référence initial :** `15a2155ceb48854aa10bb36b6beebf058ee8c9a4`
**Commit de finalisation E2E (T09 / T19 / T27) :** `0162513` (`38e7c24` script E2E · `0162513` vérification DB `app_settings` & 2× exécutions)
**PR :** #19 — `OPEN` / `isDraft: true` / `MERGEABLE` (**non fusionnée**)
**Environnement :** DEMO uniquement (base PostgreSQL 16 jetable CI `edugabon_demo`)
**Aperçu React principal :** intact (`GET http://127.0.0.1:3000/api/health` → `{"ok":true}`)

---

## 1. Règles et légende de statut

- Tests exécutés uniquement sur données synthétiques DEMO (aucune donnée réelle, aucun accès production).
- `main` non modifié, PR #19 non fusionnée, aperçu React principal non remplacé.
- Aucun compte `SUPER_ADMIN` créé ni utilisé (`SELECT count(*) FROM app_users WHERE role = 'SUPER_ADMIN'` = `0`).
- Aucun secret ni mot de passe inscrit dans le dépôt, les logs ou cette fiche.

**Légende stricte des statuts :**
- **`PASS (API/E2E CI)`** : vérifié contre le vrai serveur backend + PostgreSQL 16 en CI (`51435847187`), mais **contrôle visuel/interactif humain dans l'interface Flutter encore à effectuer**.
- **`PASS (test automatique)`** : vérifié par test unitaire/widget exécuté en CI (`51430258102`).
- **`NOT TESTED`** : test non réalisé (navigation réelle, contrôle visuel ou essai matériel/OS requis).
- **`BLOCKED`** : impossible à exécuter dans l'environnement actuel (signature Apple, matériel physique HID, imprimante).
- **`FAIL`** : anomalie fonctionnelle constatée.

**Exécutions CI de référence :**
- Docker Compose + PG 16 + Backend + Nginx + Persistance + E2E 4 rôles (**2 exécutions, `18/18 PASS` chacune**) : [`51435847187`](https://github.com/juliusnovalis-boop/Edu/actions/runs/51435847187) (`0162513`, **`success`**)
- Backend `CI` (`typecheck` + `test:security` 80/80 + migrations + build) : [`51435856639`](https://github.com/juliusnovalis-boop/Edu/actions/runs/51435856639) (PR) / [`51435847227`](https://github.com/juliusnovalis-boop/Edu/actions/runs/51435847227) (push) (**`success`**)
- `Flutter Multiplatform CI` (Analyze + 13/13 tests incl. PDF Unicode + 4 builds) : [`51430258102`](https://github.com/juliusnovalis-boop/Edu/actions/runs/51430258102) (`c5b4081`, **5/5 `success`**) — artefacts non expirés :
  - `edugabon-web` (`9 695 559` octets, ID `17704156332`)
  - `edugabon-android-apk` (`26 185 058` octets, ID `17704746774`, **non signé**)
  - `edugabon-windows-x64` (`16 799 342` octets, ID `17704955264`, **non signé**)
  - `edugabon-ios-unsigned` (`27 674 351` octets, ID `17703143973`, **`--no-codesign`**)

---

## 2. Test de démarrage et connexion

| ID | Vérification | Statut | Preuve / Ce qui reste à vérifier humainement |
|---|---|---|---|
| T01 | Ouvrir Flutter Web | `NOT TESTED` | Artefact `edugabon-web` prêt (`51430258102`), proxy `/flutter/` OK (`51435847187`), mais navigation réelle Flutter Web non testée |
| T02 | Afficher la page de connexion | `NOT TESTED` | Vérification visuelle de l'interface non effectuée |
| T03 | Connexion `ADMIN` | `PASS (API/E2E CI)` | `POST /api/auth/login` `EDU-GSSE-ADM` → `200` (`51435847187`) · UI à valider |
| T04 | Mauvais mot de passe | `PASS (API/E2E CI)` | `POST /api/auth/login` → `401` (`51435847187`) · UI à valider |
| T05 | Déconnexion | `PASS (API/E2E CI)` | `POST /api/auth/logout` → `200`, puis `GET /api/auth/me` → `401` (`51435847187`) · UI à valider |
| T06 | Actualiser après connexion | `NOT TESTED` | Persistance du cookie navigateur à contrôler dans Flutter Web |

---

## 3. Comptes de démonstration

| Identifiant | Rôle | Statut API/E2E | Vérification UI |
|---|---|---|---|
| `EDU-GSSE-ADM` | `ADMIN` | `PASS (API/E2E CI)` (`51435847187`) | `NOT TESTED` |
| `EDU-GSSE-PROF` | `TEACHER` | `PASS (API/E2E CI)` (`51435847187`) | `NOT TESTED` |
| `EDU-GSSE-PAR` | `PARENT` | `PASS (API/E2E CI)` (`51435847187`) | `NOT TESTED` |
| `EDU-GSSE-ELV` | `STUDENT` | `PASS (API/E2E CI)` (`51435847187`) | `NOT TESTED` |

*(Mots de passe générés à la volée dans `/app/.local/demo-credentials.json` uniquement — jamais inscrits dans Git ni dans ce rapport. Aucun compte `SUPER_ADMIN` créé.)*

---

## 4. Recette des fonctionnalités scolaires

| ID | Fonctionnalité | Action | Statut | Preuve exacte (`51435847187` / `51430258102`) |
|---|---|---|---|---|
| T07 | Tableau de bord | Ouvrir l'accueil | `NOT TESTED` | Contrat `unread` corrigé (`17c4b48`) ; vérification visuelle UI à effectuer |
| T08 | Élèves (liste) | Afficher la liste | `PASS (API/E2E CI)` | `GET /api/data/students` → `200`, toutes lignes `school_id = est-demo-lbv` · UI à valider |
| **T09** | **Élèves (création DEMO)** | **Créer un élève DEMO** | **`PASS (API/E2E CI)`** | **Parcours officiel vérifié 2× sans doublon (`51435847187`) :** `POST /api/data/students` direct → **`403`** ; `POST /api/auth/users` (`role: STUDENT`, `school_id: est-demo-lbv`) → **`201`** (Run #1, `userId=0192fb91-8ba6-4ec5-8004-925a22ae0455`, `studentId=3a86f225-b9f9-46cf-9c00-50448de47706`) ; `PUT /api/students/directory` (`classId=demo-cls-2ndes`, `matricule=E2E-RECETTE-T09`, `status=actif`) → **`200`** ; anti-doublon `POST /api/students/directory` (même `accountId`) → **`409`** ; `GET /api/data/students` → exactement **`1`** ligne ; `STUDENT` `POST /api/students/directory` → **`403`** ; Run #2 → `mode=reused`, `getCount=1` · UI à valider |
| T10 | Classes | Afficher les classes | `PASS (API/E2E CI)` | `GET /api/data/classes` → `200` (non vide) · UI à valider |
| T11 | Matières | Afficher les matières | `PASS (API/E2E CI)` | `GET /api/data/subjects` → `200` (non vide) · UI à valider |
| T12 | Emploi du temps | Créer séance `ADMIN` | `PASS (API/E2E CI)` | `POST`/`GET`/`PUT`/`DELETE /api/data/course_sessions` (`day_of_week: 6`) → `200/201` · UI à valider |
| T13 | Notes | Consulter les notes | `PASS (API/E2E CI)` | `GET /api/data/grades` → `200`, isolation `STUDENT` vérifiée · UI à valider |
| T14 | Bulletins | Générer PDF A4 accents | `PASS (test automatique)` | `pdf_unicode_test.dart` (`51430258102`) : `%PDF-`, `DejaVuSans`, `/ToUnicode`, `≥ 2` pages · ouverture visuelle humaine à valider |
| T15 | Présences | Enregistrer présence | `PASS (API/E2E CI)` | `POST /api/data/attendance` → `200/201` + `GET` `200` · UI à valider |
| T16 | Paiements | Consulter paiements | `PASS (API/E2E CI)` | `GET /api/data/payments` → `200` (non vide) · UI à valider |
| T17 | Documents | Créer document DEMO | `PASS (API/E2E CI)` | `POST /api/data/digital_documents` → `200/201` · UI à valider |
| T18 | Notifications | Ouvrir notifications | `PASS (API/E2E CI)` | `GET /api/notifications` → `200` (`{ items, unread }`) · UI à valider |
| **T19** | **Messagerie** | **Envoyer & relire `/api/data/messages`** | **`PASS (API/E2E CI)`** | **`POST /api/data/messages` vérifié 2× (`51435847187`) :** `ADMIN` → `EDU-GSSE-PAR` (`recipient_type: "parent"`) → **`201`** (Run #1 `msgId=my0m52r4-4w8nnw`, Run #2 `msgId=my0m53ip-iydiju`), `sender_name` forcé serveur (anti-usurpation `true`), `school_id=est-demo-lbv`, contenu & accents `é è ê à ç œ` vérifiés ; relecture `GET /api/data/messages` → **`PARENT` visible (`true`)**, **`STUDENT` isolé (`false`)**, **`ADMIN` visible (`true`)** ; accusé `POST /api/communications/receipts` → **`200`** ; `PARENT`/`STUDENT` `POST /api/data/messages` → **`403`** ; `recipient_type: "PARENT"` (majuscules) → **`400`** ; nettoyage ciblé `DELETE /api/data/messages/<id>` → **`200`**. **Voir anomalie UI `T19-FLUTTER-01` ci-dessous.** |
| T20 | Audit | Consulter le journal | `PASS (API/E2E CI)` | `GET /api/audit` → `200` (tableau) · UI à valider |
| T21 | Paramètres | Ouvrir avec `ADMIN` | `PASS (API/E2E CI)` | `GET /api/settings` → **`403`** · UI à valider |

---

## 5. Recette des permissions (côté serveur — exécutée)

| ID | Utilisateur | Action interdite | Statut | Preuve serveur (`51435847187`) |
|---|---|---|---|---|
| T22 | `TEACHER` | Modifier un emploi du temps | **`PASS (API/E2E CI)`** | `POST` et `PUT /api/data/course_sessions` → **`403`** |
| T23 | `PARENT` | Enregistrer présence par QR | **`PASS (API/E2E CI)`** | `POST /api/qr/attendance/scan` → **`403`** |
| T24 | `PARENT` | Modifier un emploi du temps | **`PASS (API/E2E CI)`** | `POST /api/data/course_sessions` → **`403`** |
| T25 | `STUDENT` | Modifier un emploi du temps | **`PASS (API/E2E CI)`** | `POST /api/data/course_sessions` → **`403`** |
| T26 | `STUDENT` | Consulter notes d'un autre élève | **`PASS (API/E2E CI)`** | `GET /api/data/grades` restreint à `≤ 1` `student_id` |
| **T27** | **`ADMIN`** | **Modifier paramètres `SUPER_ADMIN` (`PUT /api/settings`)** | **`PASS (API/E2E CI)`** | **Payload valide `{"provider":"ollama","model":"","length":"standard"}` :** `ADMIN PUT /api/settings` → **`403`** (`TEACHER`, `PARENT`, `STUDENT` → **`403`** ; route annexe `GET /api/ai/catalog` → **`403`**). **Preuve DB directe PostgreSQL** entre Run #1 et Run #2 : `T27_AI_SETTINGS_BEFORE=[ai_length=exhaustif;ai_model=;ai_provider=auto]` === `T27_AI_SETTINGS_AFTER=[ai_length=exhaustif;ai_model=;ai_provider=auto]` (`ollama` et `standard` absents). |

---

## 6. Recette multiplateforme

| Plateforme | Build / Artefact CI (`51430258102`) | Recette interactive humaine |
|---|---|---|
| **Flutter Web** | **`success`** — `edugabon-web` (9,70 Mo) | `NOT TESTED` — navigation réelle Flutter Web non testée (20 routes, CRUD UI, F5, PDF navigateur, import CSV/TSV) |
| **Android** | **`success`** — `edugabon-android-apk` (26,19 Mo, non signé) | `NOT TESTED` — installation et essais physiques Android non effectués |
| **Windows** | **`success`** — `edugabon-windows-x64` (16,80 Mo, non signé) | `NOT TESTED` — lancement et essais physiques Windows non effectués |
| **iOS** | **`success`** — `edugabon-ios-unsigned` (27,67 Mo, `--no-codesign`) | `BLOCKED` — iOS construit avec `--no-codesign`, signature Apple Developer et appareil requis |

---

## 7. Recette des périphériques

| ID | Matériel | Statut | Raison |
|---|---|---|---|
| T28 | Lecteur USB HID | `BLOCKED` | Lecteurs HID USB non testés sur matériel réel |
| T29 | Lecteur Bluetooth HID | `BLOCKED` | Lecteurs HID Bluetooth non testés sur matériel réel |
| T30 | Impression PDF | `BLOCKED` | Impression physique non testée |
| T31 | Vérification des accents | `PASS (test automatique)` / `NOT TESTED` (visuel) | `DejaVuSans` + `/ToUnicode` vérifiés par test auto (`51430258102`) ; contrôle visuel humain du PDF imprimé/ouvert requis |

*(La caméra QR reste désactivée dans cette version — saisie manuelle et HID uniquement.)*

---

## 8. Vérification des données & persistance

- **Persistance après redémarrage conteneurs (`postgres` + `backend` + `gateway`)** : **`PASS (API/E2E CI)`** (`51435847187`, `students` avant = après, `> 0`).
- **Absence de `SUPER_ADMIN` créé par le seed et les tests** : **`PASS (API/E2E CI)`** (`count = 0` avant et après E2E).
- **Idempotence 2× exécutions E2E** : **`PASS (API/E2E CI)`** (Run #1 `18/18 PASS`, Run #2 `18/18 PASS`, 0 doublon `E2E-RECETTE-T09`).
- **Isolation établissement `est-demo-lbv`** : **`PASS (API/E2E CI)`**.
- **Aucune donnée DEMO dans la production** : **`PASS (API/E2E CI)`** (base PostgreSQL 16 jetable CI exclusivement).
- **Vérification manuelle après déconnexion/reconnexion UI** : `NOT TESTED`.

---

## 9. Registre des anomalies

| Champ | `T19-FLUTTER-01` (découverte lors de l'audit du code réel pour T19) |
|---|---|
| Identifiant du test | **T19** (interface Flutter `MessagingPage`) |
| Plateforme | Flutter (Web / Android / Windows / iOS) |
| Rôle utilisé | `ADMIN` / `TEACHER` |
| Étapes de reproduction | Ouvrir `/messaging` → onglet Messages → sélectionner un `recipient_type` dans la liste déroulante (`STUDENT`, `PARENT`, `TEACHER`, `ADMIN`) et valider l'envoi |
| Résultat obtenu | `apps/flutter/lib/features/messaging/messaging_page.dart` propose `options: ['STUDENT', 'PARENT', 'TEACHER', 'ADMIN']` (majuscules), mais `src/app/api/data/[table]/route.ts:218` exige `new Set(["student", "teacher", "parent"])` (minuscules). Le serveur rejette donc la requête en **`400`** (prouvé par `upperRejected=400` dans `51435847187`) |
| Résultat attendu | Les options Flutter doivent être exactement `['student', 'teacher', 'parent']` (avec libellés français si souhaité) pour envoyer un message sans erreur `400` |
| Capture d'écran | Non applicable (audit code + preuve HTTP CI `400`) |
| Gravité | **Majeure** (bloque l'envoi de message depuis le formulaire Flutter tant que non aligné) |
| Correction effectuée | **Non** — conformément à la règle de la mission de ne pas modifier le code Flutter sans validation préalable ; à corriger dans un commit dédié avant recette UI finale |
| Nouveau test | `NOT TESTED` (côté UI Flutter) · `PASS (API/E2E CI)` côté backend avec `"parent"` en minuscules |

---

## 10. Réserves explicites & décision finale

**Points restant obligatoirement à contrôler avant fusion définitive :**
- Navigation réelle Flutter Web non testée.
- Vérification visuelle de l'interface non effectuée.
- Installation et essais physiques Android non effectués.
- Lancement et essais physiques Windows non effectués.
- iOS construit avec `--no-codesign`, signature et appareil requis.
- Lecteurs HID USB/Bluetooth non testés sur matériel réel.
- Impression physique non testée.
- Revue humaine finale de la PR non effectuée.
- Alignement mineur/majeur **`T19-FLUTTER-01`** à appliquer dans `apps/flutter/lib/features/messaging/messaging_page.dart` (`student`/`teacher`/`parent` en minuscules) avant recette UI de la messagerie.

**Décision à ce stade :**
- `RECETTE TECHNIQUE API/E2E/CI` : **`PASS` (18/18 × 2 runs + 80/80 sécurité + 13/13 Flutter + 4/4 builds CI)**
- `RECETTE UTILISATEUR GLOBALE` : **non clôturée — en attente de la correction `T19-FLUTTER-01` et des essais humains/matériels listés ci-dessus**
- **PR #19** : maintenue `OPEN` / `isDraft: true` / **non fusionnée**.

**Date :** __________________

**Responsable de recette :** __________________

**Observations :** __________________

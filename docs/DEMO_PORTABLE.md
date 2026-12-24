# Démo portable EduGabon (Windows / Linux / Serveur / CI)

Ce guide permet de reconstruire et déployer la démonstration complète **EduGabon Gestion Scolaire** sur n'importe quel PC ou serveur Linux/Windows depuis un clone Git propre, sans aucune dépendance Arena, E2B ni fichier `/tmp`.

## Prérequis

- Git
- Docker Engine / Docker Desktop (avec `docker compose`)
- Node.js 22 (uniquement pour exécuter localement les tests de sécurité hors Docker)
- *(Optionnel pour recompiler Flutter Web)* Flutter SDK 3.27.x

---

## 1. Différences entre `DEMO`, `TEST` et `PRODUCTION`

| Environnement | `APP_ENV` | Schéma PostgreSQL | Base autorisée | Rôle backend | `ALLOW_SUPERUSER_DB` |
|---|---|---|---|---|---|
| **DEMO** | `demo` | `public` (strict) | `^[a-z][a-z0-9_]*_demo$` (ex. `edugabon_demo`) | `edugabon_demo_app` (DML seul) | **Interdit / absent** |
| **TEST** | isolé (tests CI) | `public` + `prod` (base jetable `*_test`) | refusée sous `APP_ENV=demo` | rôles jetables de test | interdit en runtime |
| **PRODUCTION** | `production` | `prod` (strict) | base dédiée officielle (ex. `app_db`) | `edugabon_prod_app` (DML seul) | **Ignoré / interdit** |

---

## 2. Rôles PostgreSQL utilisés (moindre privilège)

La pile `docker-compose.demo.yml` sépare strictement **4 niveaux** (`scripts/sql/demo_bootstrap_roles.sql` & `demo_grant_and_audit.sql`) :

| Rôle | Login | Privilèges | Utilisé par |
|---|---|---|---|
| `DEMO_DB_BOOTSTRAP_USER` (`postgres`) | Oui | Superuser technique (bootstrap uniquement) | Conteneur `postgres` + création initiale des rôles dans `db-init` |
| `edugabon_demo_owner` | **Non** (`NOLOGIN`) | Propriétaire du schéma `public`, des tables et séquences | Cible de `SET ROLE` pendant les migrations |
| `edugabon_demo_migrator` | Oui (`NOINHERIT`) | DDL **uniquement** après `SET ROLE edugabon_demo_owner` | Service one-shot `db-init` (export Drizzle + migrations `0000..0009`) |
| `edugabon_demo_app` | Oui | `CONNECT`, `USAGE` sur `public`, `SELECT/INSERT/UPDATE/DELETE` tables, `USAGE/SELECT` séquences (**AUCUN `CREATE`**) | **Backend Next.js (`DATABASE_URL`)** + seed idempotent |

Le conteneur `backend` conserve `NODE_ENV=production` et ne reçoit **jamais** :
- `ALLOW_SUPERUSER_DB`
- `ALLOW_DEMO_IN_CONTAINER`
- `DEMO_DB_BOOTSTRAP_PASSWORD`
- `DEMO_DB_MIGRATOR_PASSWORD`

Au démarrage, `backend` exécute `npm run check:env:db` (`verifyDatabaseTarget()`), qui échoue immédiatement si le compte est superutilisateur ou si le schéma réel n'est pas `public`.

---

## 3. Configuration locale (aucun secret dans Git)

```bash
cp .env.example .env.demo
```

Variables **obligatoires** dans `.env.demo` (fichier ignoré par Git — utilisez 3 mots de passe aléatoires URL-safe **distincts**, sans `@ : / ? # %`, générables via `openssl rand -hex 24`) :

```env
APP_ENV=demo
DEMO_DB_BOOTSTRAP_USER=postgres
DEMO_DB_BOOTSTRAP_PASSWORD=<secret-bootstrap-aleatoire-long>
DEMO_DB_MIGRATOR_PASSWORD=<secret-migrator-aleatoire-long>
DEMO_DB_APP_PASSWORD=<secret-app-aleatoire-long>
DEMO_DB_NAME=edugabon_demo
DEMO_DB_SCHEMA=public
SESSION_SECRET=<chaine-aleatoire-longue>
DEMO_PORT=8080

# Optionnel : mots de passe locaux pour les 4 comptes démo
# (sinon générés automatiquement par CSPRNG dans /app/.local/demo-credentials.json, mode 0600)
DEMO_ADMIN_PASSWORD=
DEMO_TEACHER_PASSWORD=
DEMO_PARENT_PASSWORD=
DEMO_STUDENT_PASSWORD=
```

### Règles de validation des bases DEMO (non surchargeables)

Toute exécution de `scripts/init-demo-db.sh`, `scripts/seed-demo-complete.ts` ou `scripts/reset-demo-db.sh` applique les règles indépendantes de `scripts/lib/demo-guard.ts` / `demo-guard.sh` :

- **Acceptée** uniquement si :
  1. `APP_ENV=demo` (exact) ;
  2. `NODE_ENV` ≠ `production` (aucun contournement silencieux) ;
  3. `ALLOW_DEMO_IN_CONTAINER=true` explicitement (défaut fail-closed : `false` ; posé uniquement dans le service isolé `db-init`) ;
  4. Nom de base conforme à `^[a-z][a-z0-9_]*_demo$` (ex. `edugabon_demo`, `lycee_lbv_demo`) ;
  5. Schéma effectif **et** `search_path` vérifiés en direct sur PostgreSQL et strictement égaux à `public`.
- **Refusée systématiquement** (même si recopiée dans `DEMO_SEED_ALLOWED_DB`) :
  - `postgres`, `app_db`, `template0`, `template1`, `defaultdb`, `neondb`, `main` ;
  - tout nom contenant `prod` ou `production` (ex. `edugabon_prod`, `edugabon_prod_demo`) ;
  - toute base de test (`*_test`) sous `APP_ENV=demo` ;
  - tout schéma autre que `public` (`prod`, schéma personnalisé, vide).

---

## 4. Démarrage et déploiement sur un autre serveur

```bash
# 1. Récupérer le dépôt et préparer le répertoire Flutter Web
mkdir -p apps/flutter/build/web
# (Optionnel : compiler Flutter Web avec --base-href=/flutter/ pour l'exposer sous /flutter/)

# 2. Démarrer la pile DEMO complète (projet Compose explicite : edugabon-demo)
docker compose --env-file .env.demo -f docker-compose.demo.yml up --build -d

# 3. Vérifier l'état des services
docker compose --env-file .env.demo -f docker-compose.demo.yml ps
curl -sf http://localhost:8080/api/health
```

Ordre d'exécution garanti par Docker Compose :
1. `postgres` (PostgreSQL 16 + healthcheck) ;
2. `db-init` (one-shot isolé : rôles → migrations `0000..0009` en `SET ROLE owner` → audit bloquant → `check:migrations` → seed idempotent en `edugabon_demo_app`) ;
3. `backend` (attend `db-init` terminé avec succès → `check:env:db` → `next start`) ;
4. `gateway` (Nginx same-origin sur `http://localhost:${DEMO_PORT:-8080}` : `/api/*`, `/`, `/flutter/`).

> **Hébergement externe :** placer un reverse proxy TLS/HTTPS (Caddy, Nginx système ou Traefik) devant le port `DEMO_PORT` et ne jamais exposer le port PostgreSQL `5432` sur Internet.

### Volumes Docker isolés

Le fichier `docker-compose.demo.yml` impose `name: edugabon-demo` et labellise chaque volume (`com.edugabon.env=demo`) :
- `edugabon-demo_edugabon_demo_pgdata` (données PostgreSQL DEMO)
- `edugabon-demo_edugabon_demo_local` (identifiants générés localement, monté `:ro` dans `backend`)

Pour exécuter une deuxième pile DEMO isolée sur la même machine, définir `COMPOSE_PROJECT_NAME=edugabon-demo-alt` et un autre `DEMO_PORT`.

---

## 5. Comptes de démonstration (aucun `SUPER_ADMIN`)

| Rôle | Identifiant |
|---|---|
| `ADMIN` | `EDU-GSSE-ADM` |
| `TEACHER` | `EDU-GSSE-PROF` |
| `PARENT` | `EDU-GSSE-PAR` |
| `STUDENT` | `EDU-GSSE-ELV` |

Lecture locale des mots de passe générés (ne jamais les publier dans Git ni dans un chat) :

```bash
docker compose --env-file .env.demo -f docker-compose.demo.yml exec backend cat /app/.local/demo-credentials.json
```

---

## 6. Sauvegarde des données DEMO

```bash
# Sauvegarde logique depuis le conteneur PostgreSQL
mkdir -p backups
docker compose --env-file .env.demo -f docker-compose.demo.yml exec -T postgres \
  pg_dump -Fc -U postgres edugabon_demo > backups/edugabon_demo-$(date +%Y%m%d-%H%M%S).dump
chmod 600 backups/edugabon_demo-*.dump
```

Hors Docker, utilisez `DATABASE_URL=... bash scripts/db-backup.sh backup` (voir `scripts/db-backup.sh`).

---

## 7. Réinitialisation (strictement limitée à une base DEMO jetable)

```bash
# Prévisualisation sans suppression (vérifie .env.demo, base et volumes ciblés)
APP_ENV=demo DEMO_ENV_FILE=.env.demo bash scripts/reset-demo-db.sh --confirm-demo-reset --dry-run

# Reset effectif (NE JAMAIS lancer sur des données DEMO à conserver)
APP_ENV=demo DEMO_ENV_FILE=.env.demo bash scripts/reset-demo-db.sh --confirm-demo-reset
```

Le script exige `--confirm-demo-reset`, `APP_ENV=demo` dans l'appelant **et** dans le fichier `.env.demo`, `NODE_ENV != production`, un nom de base conforme `*_demo`, et affiche la base et les volumes ciblés avant toute suppression.

---

## 8. Tests de sécurité

```bash
# Tests unitaires et fonctionnels shell/TS/contrats Docker (aucune DB requise)
npm run test:demo-security

# Suite globale de sécurité applicative
npm run test:security

# Suite d'isolation dual-schéma (base temporaire dédiée requise, jamais app_db)
TEST_DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:5432/edugabon_test" npm run test:isolation
```

En CI GitHub Actions :
- `.github/workflows/ci.yml` exécute `test:security`, `test:demo-security`, `check-migrations`, `test:isolation` et le build Next.js.
- `.github/workflows/stabilization-verify.yml` démarre réellement la pile `docker-compose.demo.yml`, vérifie les attributs PostgreSQL réels, prouve que `edugabon_demo_app` ne peut pas exécuter `CREATE TABLE`, prouve que `edugabon_demo_migrator` peut migrer via `SET ROLE edugabon_demo_owner`, vérifie l'absence de `ALLOW_SUPERUSER_DB` et de secrets bootstrap/migrator dans `backend`, contrôle l'idempotence de `db-init` et exécute la suite E2E 4 rôles.

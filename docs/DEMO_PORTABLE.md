# Démo portable EduGabon (Windows / Linux / Serveur / CI)

Ce guide permet de reconstruire la démonstration complète **EduGabon Gestion Scolaire** depuis un clone Git propre, sans aucune dépendance Arena, E2B ni fichier `/tmp`.

## Prérequis

- Git
- Docker Engine / Docker Desktop (avec `docker compose`)
- *(Optionnel pour recompiler Flutter Web localement)* Flutter SDK 3.x

## 1. Configuration locale (aucun secret dans Git)

```bash
cp .env.example .env.demo
```

Renseignez dans `.env.demo` (fichier ignoré par Git) :

```env
APP_ENV=demo
DEMO_DB_USER=edugabon_demo
DEMO_DB_PASSWORD=<mot-de-passe-local-long>
DEMO_DB_NAME=edugabon_demo
SESSION_SECRET=<chaine-aleatoire-longue>
DEMO_PORT=8080

# Optionnel : mots de passe locaux pour les 4 comptes démo
# (sinon générés automatiquement en CSPRNG dans .local/demo-credentials.json)
DEMO_ADMIN_PASSWORD=
DEMO_TEACHER_PASSWORD=
DEMO_PARENT_PASSWORD=
DEMO_STUDENT_PASSWORD=
```

## 2. Démarrage de la démo

```bash
# Linux / macOS / Git Bash
mkdir -p apps/flutter/build/web
docker compose --env-file .env.demo -f docker-compose.demo.yml up --build -d
```

Services démarrés :
- `postgres` : PostgreSQL 16 (volume persistant `edugabon_demo_pgdata`).
- `backend` : API Next.js + initialisation schéma + migrations `0000`–`0009` + seed idempotent (`est-demo-lbv`).
- `gateway` : Nginx same-origin sur `http://localhost:8080` :
  - `/api/*` → backend Next.js (`http://localhost:8080/api/health`)
  - `/` → application React existante
  - `/flutter/` → build Flutter Web (si compilé dans `apps/flutter/build/web/`)

## 3. Comptes de démonstration (aucun `SUPER_ADMIN`)

Le seed `scripts/seed-demo-complete.ts` crée uniquement les 4 rôles démo (statut `DEMO`, établissement `est-demo-lbv`) :

| Rôle | Identifiant |
|---|---|
| `ADMIN` | `EDU-GSSE-ADM` |
| `TEACHER` | `EDU-GSSE-PROF` |
| `PARENT` | `EDU-GSSE-PAR` |
| `STUDENT` | `EDU-GSSE-ELV` |

Les mots de passe ne sont **jamais** stockés dans Git. Pour les lire en local (si générés automatiquement) :

```bash
docker compose --env-file .env.demo -f docker-compose.demo.yml exec backend cat /app/.local/demo-credentials.json
```

## 4. Réinitialisation (strictement limitée à DEMO)

```bash
APP_ENV=demo bash scripts/reset-demo-db.sh --confirm-demo-reset
```

Ce script refuse toute exécution si `APP_ENV != demo` ou sans le drapeau `--confirm-demo-reset`.

## 5. Sécurité & limites

- Aucune base de production n'est utilisée.
- Le script `init-demo-db.sh` et `seed-demo-complete.ts` refusent le schéma `prod` et toute base absente de `DEMO_SEED_ALLOWED_DB`.
- La caméra QR reste désactivée : seules la saisie manuelle et les douchettes HID USB/Bluetooth sont autorisées.
- En hébergement distant, placer un terminaison TLS/HTTPS devant Nginx.

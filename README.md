# EduSync Pro

Plateforme de gestion scolaire — Next.js (App Router) + PostgreSQL (Drizzle ORM).

## IA

### Providers

- **Gemini** (`gemini`) — niveau gratuit Google, priorité 1
- **OpenRouter** (`openrouter`) — mécanisme `openrouter/free` + modèles `:free`, priorité 2
- **Hugging Face** (`huggingface`) — bloqué tant que le pricing n'est pas vérifié
- **Ollama Cloud** (`ollama`) — additif, bloqué par défaut (pricing inconnu), voir FREE ONLY

### Secrets

Toutes les clés / API tokens sont stockés **exclusivement dans `.env`**
(jamais dans le code source, jamais versionné, jamais exposé au frontend).

Variables serveur :

```
OLLAMA_API_KEY=
OLLAMA_BASE_URL=https://ollama.com

GEMINI_API_KEY=
OPENROUTER_API_KEY=
HF_TOKEN=
```

Modèles Ollama (IDs publics, optionnels) :

```
# OLLAMA_MODEL_DEFAULT=
# OLLAMA_MODEL_GENERAL=
# OLLAMA_MODEL_EDUCATION=
# OLLAMA_MODEL_REASONING=
# OLLAMA_MODEL_MATH=
# OLLAMA_MODEL_FALLBACK=
```

> Ne mettre AUCUNE vraie valeur ici ni dans `.env.example`.

### FREE ONLY

Politique stricte :

- prix > 0 → **BLOQUÉ**
- prix inconnu → **BLOQUÉ** (`UNKNOWN_PRICING`)
- prix non vérifiable → **BLOQUÉ**
- gratuité prouvée → autorisé

Ollama Cloud n'est autorisé que lorsqu'un modèle est explicitement listé dans
`OLLAMA_FREE_VERIFIED_MODELS` (preuve humaine de gratuité configurée côté hébergeur).
Le catalogue `src/lib/server/ai-models.ts` ne constitue **pas** une preuve de gratuité.

### Architecture

```
Route (/api/ai/chat, /api/ai/gateway, …)
→ aiGuard          # auth + RBAC + environnement
→ aiGateway        # quotas, cache, audit, FREE ONLY
→ aiRouter         # décision provider/modèle + fallback chain
→ aiPolicy         # checkModelIsFree / PROVIDER_PRIORITY
→ Provider         # gemini | openrouter | ollama (server-only)
```

Aucun appel provider direct depuis une route ou le frontend.
Chaque appel passe par `AIQuotaManager` (compteurs persistants) et l'audit.

### Tests

```
npm run test:ollama       # intégration Ollama (19 cas, aucune clé réelle requise)
npm run db:check-ai-quota # schéma des compteurs de quota
npm run typecheck         # tsc --noEmit
```

## Environnements — une base, deux espaces isolés (phase 1D.3)

| | **DEMO** | **PRODUCTION** |
|---|---|---|
| Variable | `APP_ENV=demo` | `APP_ENV=production` |
| Schéma PostgreSQL | `public` | `prod` |
| Rôle applicatif | `edugabon_demo_app` | `edugabon_prod_app` |
| Données | jeu fictif (seed) | données scolaires réelles |
| Seed / reset | autorisés (`POST /api/seed`, reset avec `confirm=RESET_DEMO`) | **refusés (403)** |
| SUPER_ADMIN | provisionnement **refusé** | `npx tsx scripts/provision-super-admin.ts` |
| `SESSION_SECRET` | recommandé | **obligatoire** |

Les **deux déploiements utilisent le même dépôt, le même commit et le même
code source** : seule leur configuration serveur diffère. Le cookie
`edusync_env`, l'en-tête `x-edusync-env` et le chemin `/demo` ne servent
qu'à la navigation : **ils ne choisissent plus jamais la base**.

```bash
# Pré-vol de configuration (requis avant tout démarrage)
npm run check:env          # variables seulement
npm run check:env:db       # + vérification de la cible PostgreSQL

# Démarrage (prestart exécute automatiquement check:env)
npm run build && npm start

# Migrations — TOUJOURS ciblées, avec le rôle migrateur de l'espace
npm run db:push:demo       # schéma public
npm run db:push:prod       # schéma prod

# Sauvegarde / retour arrière
npm run db:backup          # backups/appdb-<date>.dump + schéma + rôles

# Provisionnement du SUPER_ADMIN officiel (PRODUCTION uniquement)
APP_ENV=production npm run admin:provision

# Tests
npm run test:security
```

> **Migration des rôles PostgreSQL** : `scripts/sql/01_roles.sql` →
> `02_grants.sql` → `03_default_privileges.sql` →
> `04_transfer_ownership.sql` → `05_rate_limit_tables.sql`.
> Chaque fichier est **idempotent**, non exécuté automatiquement, et doit
> être appliqué **après** `npm run db:backup`.

> **Variables** : `APP_ENV`, `DATABASE_URL`, `SESSION_SECRET`,
> `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PASSWORD`, `SEED_DEMO_ACCOUNTS`,
> `DEMO_ADMIN_PASSWORD`, `DEMO_TEACHER_PASSWORD`, `DEMO_STUDENT_PASSWORD`
> — documentées dans `.env.example`. **Aucun secret n'est enregistré dans GitHub.**

# EduGabon Gestion Scolaire — Instructions de développement

Application de gestion scolaire : **Next.js (App Router) + SPA React Router + PostgreSQL/Drizzle**.
Deux espaces applicatifs dans une même base : `public` = **DEMO**, `prod` = **PRODUCTION** (voir `scripts/sql/` et `scripts/migrate-to-architecture.sh`).

---

## ⚠ RÈGLE PERMANENTE — WORKFLOW PREVIEW (Arena.ai)
*Phase 1D.5.2-D — ajout obligatoire*

**Le fonctionnement du panneau Preview est un critère obligatoire de livraison.**
Un build vert **n'est pas** une preuve du bon fonctionnement visuel.
Un healthcheck HTTP 200 **n'est pas** non plus une preuve.
Une page vide **ne doit jamais** être présentée comme une livraison réussie.

> Ces trois contrôles sont **distincts** et tous obligatoires :
> 1. Build réussi (`npm run build` exit 0)
> 2. Healthcheck HTTP (`GET /api/health` → `{"ok":true}`)
> 3. Application réellement rendue dans un navigateur (Playwright, contenu hydraté visible)

### AVANT DE TERMINER UNE MODIFICATION, obligatoirement :

1. **Vérifier TypeScript** :
   ```bash
   npx next typegen && npm exec tsc -- --noEmit --pretty false
   ```
2. **Vérifier les fichiers modifiés avec ESLint** :
   ```bash
   npx eslint <fichiers modifiés>
   ```
3. **Construire l'application** : `npm run build`.
4. **Démarrer le Preview** (`build_and_start` de la plateforme, ou
   `npm run preview:arena` pour un lancement explicite en démonstration).
5. **Ouvrir réellement le rendu navigateur disponible** — pas seulement `curl`
   ni le healthcheck :
   ```bash
   node scripts/test-preview-browser.mjs http://127.0.0.1:3000
   ```
   (Playwright + Chromium : `npx playwright install chromium` si les navigateurs
   ne sont pas encore installés.)
   Les captures sont écrites dans `.preview/` (ignoré par Git) et **doivent être
   ouvertes et regardées**, pas seulement générées.
6. **Vérifier la route concernée** (statut HTTP **et** contenu attendu après hydratation).
7. **Contrôler les erreurs JavaScript** (console, `pageerror`).
8. **Contrôler les requêtes réseau** (404, 500, bundles en échec).
9. **Vérifier que le contenu apparaît après hydratation** — le Splash du HTML
   initial ne prouve rien : le test doit attendre `waitForSelector` sur un
   élément interactif réel.
10. **Ne jamais clôturer une tâche avec un Preview blanc.**

> **Aucune fonctionnalité ne doit être déclarée terminée sur la seule base d'un
> build vert.** Cette règle s'applique à **toutes les futures phases**, y compris
> les changements exclusivement backend lorsqu'ils peuvent affecter le
> démarrage du serveur ou les routes API.

### Commandes de démarrage

```bash
npm start                # officiel : exige APP_ENV explicite (fail-fast sur APP_ENV_MISSING)
npm run preview:arena    # réservé au Preview Arena : injecte APP_ENV=demo et ALLOW_SUPERUSER_DB=true
                         # UNIQUEMENT dans le processus enfant — jamais dans un fichier de config
```

**Différence critique :**
- `npm start` → `prestart` (check-env.ts) → `next start --hostname 0.0.0.0`
  - Exige `APP_ENV` présent dans l'environnement ou dans `.env` / `.env.local`
  - Sans `APP_ENV` → `ConfigError: APP_ENV_MISSING` → exit 2 (fail-fast)
- `npm run preview:arena` → `node scripts/start-arena-preview.mjs`
  - Charge `.env.local` / `.env` PUIS pose `APP_ENV=demo` dans `childEnv`
  - Contourne `prestart` (car APP_ENV est déjà prêt dans le processus enfant)
  - Vérifie `/api/health` → `{ok:true}` avant de déclarer le serveur prêt

### Configuration du sandbox Arena (`.env.local`)

```bash
# .env.local — instance de DÉMONSTRATION locale (sandbox Arena)
# APP_ENV est posé ICI explicitement — aucun repli implicite dans le code.
APP_ENV=demo
ALLOW_SUPERUSER_DB=true      # transition sandbox : à retirer après scripts/sql/01_roles.sql
SEED_DEMO_ACCOUNTS=true      # amorçage des comptes démo
```

**Ce qui est interdit :**
- Écrire `APP_ENV=demo` dans `env-config.ts` ou `check-env.ts` comme repli implicite
- Écrire `APP_ENV=demo` dans `.env.production` (chargé automatiquement par Next.js au `start`)
- Passer `ALLOW_SUPERUSER_DB=true` à un déploiement `APP_ENV=production`
- Désactiver `verifyDatabaseTarget` ou `assertDatabaseTarget` pour faciliter le Preview

### Dépannage rapide du Preview blanc

| Symptôme | Cause la plus fréquente | Vérification |
|---|---|---|
| Serveur absent, healthcheck en échec | `check-env.ts` échoue (`APP_ENV_MISSING`) | `npx tsx scripts/check-env.ts` ; vérifier `APP_ENV` dans `.env.local` |
| Serveur démarre mais API en 500 | `verifyDatabaseTarget` : rôle superuser sans `ALLOW_SUPERUSER_DB=true` | `curl /api/auth/me` → **401** = OK ; **500** = `ConfigError` |
| Écran de chargement figé | exception côté client, hydratation bloquée | console navigateur + `curl /` (le Splash doit être dans le HTML) |
| Assets absents (blanc total) | build incomplet ou `.next/` absent | vérifier `/_next/static/…` en 200 ; relancer `npm run build` |
| `npm run preview:arena` → port déjà utilisé | processus Next.js précédent encore actif | `fuser -k 3000/tcp` puis relancer |

---

## Commandes utiles

```bash
npm run check:env            # pré-vol de configuration (lit .env.local et .env)
npm run check:env:db         # + vérification de la cible PostgreSQL réelle
npm run test:security        # 39 tests de sécurité (nécessite `git init` si hors dépôt Git)
npm run test:isolation       # tests d'isolement DEMO/PRODUCTION (base isolée requise)
npm run db:backup            # sauvegarde complète dans backups/
npm run db:push:demo         # migrations ciblées espace DEMO (schéma public)
npm run db:push:prod         # migrations ciblées espace PRODUCTION (schéma prod)
npm run admin:provision      # provisionnement SUPER_ADMIN (PRODUCTION uniquement)
```

## Tests navigateur (Playwright)

```bash
# Installation initiale (une seule fois)
npx playwright install chromium

# Test rapide visuel
node scripts/test-preview-browser.mjs http://127.0.0.1:3000
# Captures dans .preview/ (ignoré par Git)

# Script de test complet (connexion + navigation)
node /tmp/pw-login.mjs   # exemple de script ad hoc — ne pas versionner
```

## Conventions

- `src/app` (routes App Router) · `src/lib/server` (configuration, sécurité, métier) ·
  `src/db` (accès aux données) · `src/spa` (client : `pages/`, `components/`, `lib/`) ·
  `scripts/` (outillage et tests) · `drizzle/` (migrations SQL).
- Aucune connexion superuser dans l'application ; l'environnement vient de la
  **configuration serveur** (`APP_ENV`), jamais d'un cookie ni d'un en-tête.
- `APP_ENV` est lu **exclusivement côté serveur** et ne peut jamais être injecté
  par l'interface utilisateur (cookie `edusync_env`, header, chemin `/demo`).
- Identité visuelle : palette officielle EduGabon (`#12355B`, `#0E8F6E`, `#F4C542`,
  `#F7F3EA`), premier thème validé, effets de motion design conservés.
- Les sauvegardes vivent dans `backups/` (mode 700/600) et sont exclues de Git.
- Ne jamais modifier les fonctionnalités scolaires existantes sans cause technique précise.
- Ne jamais reconstruire EduGabon à partir de zéro pour résoudre un problème de configuration.

## Sauvegardes (Phase 1D.5.2-C et ultérieures)

Les sauvegardes validées en Phase 1D.5.2-C (dump complet, DDL, rôles, manifeste SHA-256)
sont conservées dans `backups/` avec les protections suivantes :
- Répertoire en mode 700, fichiers en mode 600
- Entrée `backups/` dans `.gitignore` (jamais versionnés)
- Jamais déplacés vers un dossier public
- Vérification : `ls -la backups/` → aucun fichier world-readable

## Architecture de configuration (Phase 1D.5.2-D)

```
env-config.ts → loadConfig()
  ✓ APP_ENV obligatoire (ConfigError APP_ENV_MISSING si absent)
  ✓ DATABASE_URL obligatoire
  ✓ SESSION_SECRET obligatoire en production
  ✗ Plus de repli implicite APP_ENV=demo (supprimé en 1D.5.2-D)

check-env.ts (prestart)
  ✓ Charge .env.local → .env (sans écraser process.env)
  ✓ Appelle loadConfig() → fail-fast si APP_ENV absent
  ✗ Plus de repli implicite APP_ENV=demo (supprimé en 1D.5.2-D)

start-arena-preview.mjs (preview:arena)
  ✓ Seul point d'entrée autorisé à démarrer en mode demo
  ✓ Injecte APP_ENV=demo dans childEnv uniquement
  ✓ Contourne prestart (APP_ENV déjà présent dans childEnv)
  ✓ Vérifie /api/health avant de déclarer le serveur prêt
  ✗ Ne touche jamais aucun fichier de configuration
  ✗ N'est jamais exécuté si APP_ENV=production est déjà présent
```

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# EduGabon Gestion Scolaire — Instructions de développement

Application de gestion scolaire : **Next.js (App Router) + SPA React Router + PostgreSQL/Drizzle**.
Deux espaces applicatifs dans une même base : `public` = **DEMO**, `prod` = **PRODUCTION** (voir `scripts/sql/` et `scripts/migrate-to-architecture.sh`).

---

## ⚠ RÈGLE PERMANENTE — WORKFLOW PREVIEW (Arena.ai)

**Le fonctionnement du panneau Preview est un critère obligatoire de livraison.**
Un build vert **n'est pas** une preuve du bon fonctionnement visuel. Un healthcheck HTTP 200 **n'est pas** non plus une preuve. Une page vide **ne doit jamais** être présentée comme une livraison réussie.

### APRÈS CHAQUE MODIFICATION, obligatoirement :

1. **Vérifier TypeScript** :
   ```bash
   npx next typegen && npm exec tsc -- --noEmit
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
   (Playwright + Chromium : `npx playwright install chromium` puis
   `npx playwright install-deps chromium` si une librairie système manque).
   Les captures sont écrites dans `.preview/` (ignoré par Git) et **doivent être
   ouvertes et regardées**, pas seulement générées.
6. **Vérifier la route concernée** (statut HTTP **et** contenu attendu).
7. **Contrôler les erreurs JavaScript** (console, `pageerror`).
8. **Contrôler les requêtes réseau** (404, 500, bundles en échec).
9. **Vérifier que le contenu apparaît après hydratation** — le Splash du HTML
   initial ne prouve rien : le test doit attendre le rendu final.
10. **Ne jamais clôturer une tâche avec un Preview blanc.**

> **Aucune fonctionnalité ne doit être déclarée terminée sur la seule base d'un
> build vert.** Cette règle s'applique à **toutes les futures phases**, y compris
> les changements exclusivement backend lorsqu'ils peuvent affecter le
> démarrage du serveur ou les routes API.

### Commandes de démarrage

```bash
npm start                # officiel : exige une configuration explicite (fail-fast)
npm run preview:arena    # réservé au Preview Arena : définit APP_ENV=demo
                         # uniquement pour son processus enfant, n'écrit aucun fichier
```

### Dépannage rapide du Preview blanc

| Symptôme | Cause la plus fréquente | Vérification |
|---|---|---|
| Serveur absent, healthcheck en échec | `prestart` → `scripts/check-env.ts` échoue (`APP_ENV_MISSING`) | `npx tsx scripts/check-env.ts` ; vérifier `APP_ENV` dans `.env.production` / `.env.local` / `.env` |
| Page OK mais API en 500 | `APP_ENV` absente **des workers Next** (les fichiers `.env` sont relus par `next start`, pas par le pré-vol) | `curl /api/auth/me` → **401** = OK ; **500** = `ConfigError` |
| Écran de chargement figé | exception côté client | console navigateur + `curl /` (le Splash doit être présent dans le HTML) |
| Assets absents | build incomplet | vérifier `/_next/static/…` en 200 |

### Ce qu'il ne faut **jamais** faire pour rendre l'aperçu visible
- Ajouter de repli silencieux vers `production`, désactiver `check-env`, contourner
  `verifyDatabaseTarget`, désactiver `ALLOW_SUPERUSER_DB` en production, ou
  modifier les permissions de production.

### Configuration minimale de l'aperçu local
```bash
# .env.production (et/ou .env.local) — instance de DÉMONSTRATION
APP_ENV=demo
ALLOW_SUPERUSER_DB=true      # transition : à retirer après scripts/sql/01_roles.sql
```
Vérification : `npx tsx scripts/check-env.ts` → exit 0, puis `curl /api/auth/me` → **401**.

---

## Commandes utiles

```bash
npm run check:env            # pré-vol de configuration
npm run check:env:db         # + vérification de la cible PostgreSQL
npm run test:security        # 39 tests de sécurité
npm run test:isolation       # tests d'isolement DEMO/PRODUCTION (base isolée requise)
npm run db:backup            # sauvegarde complète dans backups/
npm run db:push:demo         # migrations ciblées espace DEMO
npm run db:push:prod         # migrations ciblées espace PRODUCTION
npm run admin:provision      # provisionnement SUPER_ADMIN (PRODUCTION uniquement)
```

## Conventions

- `src/app` (routes App Router) · `src/lib/server` (configuration, sécurité, métier) ·
  `src/db` (accès aux données) · `src/spa` (client : `pages/`, `components/`, `lib/`) ·
  `scripts/` (outillage et tests) · `drizzle/` (migrations SQL).
- Aucune connexion superuser dans l'application ; l'environnement vient de la
  **configuration serveur** (`APP_ENV`), jamais d'un cookie ni d'un en-tête.
- Identité visuelle : palette officielle EduGabon (`#12355B`, `#0E8F6E`, `#F4C542`,
  `#F7F3EA`), premier thème validé, effets de motion design conservés.
- Les sauvegardes vivent dans `backups/` (mode 700/600) et sont exclues de Git.

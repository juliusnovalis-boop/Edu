# Compilation et installation multiplateforme — EduGabon Flutter

L'application Flutter EduGabon vit dans `apps/flutter/` et partage une base de code unique entre **Web, Android, iOS et Windows**.

## Configuration de l'URL backend

Passez l'URL du backend Next.js à la compilation via `--dart-define` :

- **Web same-origin (reverse proxy Nginx / déploiement unique)** : laisser vide (`defaultValue: ''`).
- **Android / iOS / Windows** : fournir l'URL HTTPS complète :
  `--dart-define=API_BASE_URL=https://votre-backend.exemple`

## Initialisation locale des dossiers natifs

Les dossiers `web/`, `android/`, `ios/` et `windows/` ne sont pas figés dans Git tant que la signature n'est pas configurée ; ils sont générés proprement par le workflow CI (`.github/workflows/flutter-ci.yml`) sans écraser `lib/`, `test/`, `assets/` ni `pubspec.yaml`.

Pour les générer localement :

```bash
flutter create --project-name edugabon_flutter --org ga.edugabon --platforms=web,android,ios,windows /tmp/eg_scaffold
cp -rn /tmp/eg_scaffold/{web,android,ios,windows} apps/flutter/
```

## 1. Flutter Web (Linux / macOS / Windows)

```bash
cd apps/flutter
flutter pub get
flutter build web --release
```

Le résultat `apps/flutter/build/web/` est servi directement par `docker/nginx-demo.conf` sous `/flutter/` (même origine que `/api/*` → cookies `HttpOnly` sans CORS fragile).

## 2. Android (Linux / Windows + JDK 17 + Android SDK)

```bash
cd apps/flutter
flutter build apk --release --dart-define=API_BASE_URL=https://votre-backend.exemple
```

Pour Google Play (`.aab` signé), configurer un keystore local (jamais commité) via `android/key.properties` puis exécuter `flutter build appbundle --release`.

## 3. iOS (macOS + Xcode + CocoaPods uniquement)

```bash
cd apps/flutter
flutter build ios --release --no-codesign --dart-define=API_BASE_URL=https://votre-backend.exemple
```

La compilation iOS **n'est pas possible sous Linux** ; elle est exécutée automatiquement sur le runner GitHub Actions `macos-latest`. Pour distribuer via TestFlight / App Store, ouvrir `ios/Runner.xcworkspace` dans Xcode avec un compte Apple Developer.

## 4. Windows (Windows + Visual Studio 2022 outils C++ uniquement)

```powershell
cd apps\flutter
flutter build windows --release --dart-define=API_BASE_URL=https://votre-backend.exemple
```

La compilation Windows **n'est pas possible sous Linux** ; elle est exécutée automatiquement sur le runner GitHub Actions `windows-latest`.

## Sécurité multiplateforme

- **Aucune caméra QR** (aucun plugin caméra autorisé ; douchette HID USB/Bluetooth et saisie manuelle uniquement).
- **Aucun `cleartext` / `allowMixedContent`** (HTTPS strict en natif).
- **Web** : cookie `HttpOnly` uniquement — zéro jeton dans `localStorage` ou `sessionStorage`.
- **Natif** : jeton Bearer stocké dans `flutter_secure_storage` (Keystore / Keychain / Credential Manager).

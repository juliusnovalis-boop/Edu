/// Configuration d'environnement de l'application EduGabon Flutter.
///
/// L'URL du backend est injectée au build via `--dart-define=API_BASE_URL=...`.
/// - Sur Web same-origin (reverse proxy Nginx / déploiement unique) : chaîne vide.
/// - Sur Android / iOS / Windows : URL HTTPS complète du backend EduGabon.
///
/// Aucun choix de base de données n'est jamais envoyé par le client.
class AppConfig {
  AppConfig._();

  static const String appName = 'EduGabon';
  static const String appSubtitle = 'Gestion Scolaire';

  /// Base URL de l'API Next.js (ex. `https://edu-sync-pro-nine.vercel.app`).
  static const String apiBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: '',
  );

  /// Environnement affiché (informatif uniquement — la vérité reste serveur).
  static const String environmentLabel = String.fromEnvironment(
    'APP_ENV_LABEL',
    defaultValue: 'demo',
  );

  /// Délai réseau standard (secondes).
  static const Duration connectTimeout = Duration(seconds: 15);
  static const Duration receiveTimeout = Duration(seconds: 30);

  /// Extensions strictement autorisées pour l'import élève (aligné LOT5/LOT6A).
  static const List<String> allowedImportExtensions = <String>['csv', 'tsv'];

  /// Caméra QR strictement désactivée (douchette HID USB/Bluetooth + saisie manuelle uniquement).
  static const bool qrCameraEnabled = false;
}

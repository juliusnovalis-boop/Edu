import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Stockage sécurisé du jeton Bearer pour les plateformes **natives uniquement**.
///
/// Règle absolue EduGabon :
/// - Sur **Flutter Web** (`kIsWeb == true`), AUCUN jeton n'est jamais écrit dans
///   `localStorage` ni `sessionStorage`. L'authentification repose exclusivement
///   sur le cookie `HttpOnly` géré par le navigateur (`withCredentials = true`).
/// - Sur **Android / iOS / Windows**, le jeton est conservé dans le coffre
///   sécurisé du système via `flutter_secure_storage` (Keystore / Keychain /
///   Credential Manager).
class SessionTokenStorage {
  SessionTokenStorage({FlutterSecureStorage? storage})
      : _storage = storage ??
            const FlutterSecureStorage(
              aOptions: AndroidOptions(encryptedSharedPreferences: true),
              iOptions: IOSOptions(
                accessibility: KeychainAccessibility.first_unlock_this_device,
              ),
            );

  static const String _tokenKey = 'edugabon.auth.bearer_token';
  final FlutterSecureStorage _storage;

  Future<String?> readToken() async {
    if (kIsWeb) return null;
    try {
      return await _storage.read(key: _tokenKey);
    } catch (_) {
      return null;
    }
  }

  Future<void> writeToken(String token) async {
    if (kIsWeb) return;
    await _storage.write(key: _tokenKey, value: token);
  }

  Future<void> clearToken() async {
    if (kIsWeb) return;
    try {
      await _storage.delete(key: _tokenKey);
    } catch (_) {
      /* ignore */
    }
  }
}

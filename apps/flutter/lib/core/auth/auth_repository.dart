import 'package:flutter/foundation.dart';
import '../errors/api_exception.dart';
import '../network/dio_client.dart';
import '../platform/session_storage.dart';
import 'session_model.dart';

class AuthRepository {
  const AuthRepository(this._client, this._tokenStorage);

  final EduDioClient _client;
  final SessionTokenStorage _tokenStorage;

  Future<SessionUser> login({
    required String identifier,
    required String password,
  }) async {
    final res = await _client.post<Map<String, dynamic>>(
      '/api/auth/login',
      data: {
        'identifier': identifier.trim(),
        'password': password,
      },
    );
    final data = res.data ?? const <String, dynamic>{};
    final sessionMap = data['session'];
    if (sessionMap is! Map<String, dynamic>) {
      throw const ApiException(
        message: 'Réponse de connexion invalide reçue du serveur.',
      );
    }

    // Natif uniquement : persiste le jeton Bearer dans flutter_secure_storage.
    // Sur Web, la session vit exclusivement dans le cookie HttpOnly.
    if (!kIsWeb) {
      final token = data['token'];
      if (token is String && token.isNotEmpty) {
        await _tokenStorage.writeToken(token);
      }
    }

    return SessionUser.fromJson(sessionMap);
  }

  Future<SessionUser?> fetchSession() async {
    try {
      final res = await _client.get<Map<String, dynamic>>('/api/auth/me');
      final sessionMap = res.data?['session'];
      if (sessionMap is Map<String, dynamic>) {
        return SessionUser.fromJson(sessionMap);
      }
      return null;
    } on ApiException catch (e) {
      if (e.isUnauthorized) {
        await _tokenStorage.clearToken();
        return null;
      }
      rethrow;
    }
  }

  Future<void> logout() async {
    try {
      await _client.post<Map<String, dynamic>>('/api/auth/logout');
    } finally {
      await _tokenStorage.clearToken();
    }
  }

  Future<void> changePassword({
    required String currentPassword,
    required String newPassword,
  }) async {
    await _client.put<Map<String, dynamic>>(
      '/api/auth/password',
      data: {
        'currentPassword': currentPassword,
        'newPassword': newPassword,
      },
    );
  }
}

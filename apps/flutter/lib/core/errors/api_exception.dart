import 'package:dio/dio.dart';

/// Exception API centralisée d'EduGabon.
/// Traduit proprement les codes HTTP 400/401/403/404/415/429/500/503 et les
/// pertes réseau, sans jamais exposer de secret ni de stack trace.
class ApiException implements Exception {
  const ApiException({
    required this.message,
    this.statusCode,
    this.retryAfterSeconds,
    this.isNetworkError = false,
  });

  final String message;
  final int? statusCode;
  final int? retryAfterSeconds;
  final bool isNetworkError;

  bool get isUnauthorized => statusCode == 401;
  bool get isForbidden => statusCode == 403;
  bool get isRateLimited => statusCode == 429;
  bool get isUnavailable => statusCode == 503;

  static ApiException fromDio(DioException error) {
    final res = error.response;
    if (res == null) {
      return const ApiException(
        message: 'Connexion au serveur impossible. Vérifiez votre réseau et réessayez.',
        isNetworkError: true,
      );
    }

    final status = res.statusCode ?? 500;
    final retryRaw = res.headers.value('retry-after');
    final retryAfter = retryRaw != null ? int.tryParse(retryRaw.trim()) : null;

    String? serverMessage;
    final data = res.data;
    if (data is Map && data['error'] is String) {
      serverMessage = (data['error'] as String).trim();
    } else if (data is Map && data['message'] is String) {
      serverMessage = (data['message'] as String).trim();
    }

    if (serverMessage != null && serverMessage.isNotEmpty) {
      return ApiException(
        message: serverMessage,
        statusCode: status,
        retryAfterSeconds: retryAfter,
      );
    }

    switch (status) {
      case 400:
        return ApiException(message: 'Requête invalide.', statusCode: status);
      case 401:
        return ApiException(
          message: 'Session expirée ou non authentifiée.',
          statusCode: status,
        );
      case 403:
        return ApiException(
          message: 'Accès refusé : permissions insuffisantes.',
          statusCode: status,
        );
      case 404:
        return ApiException(message: 'Ressource introuvable.', statusCode: status);
      case 410:
        return ApiException(
          message: 'Ce code ou lien a expiré.',
          statusCode: status,
        );
      case 415:
        return ApiException(
          message: 'Format de requête non pris en charge (JSON attendu).',
          statusCode: status,
        );
      case 429:
        final wait = retryAfter != null ? ' Réessayez dans $retryAfter s.' : '';
        return ApiException(
          message: 'Trop de requêtes.$wait',
          statusCode: status,
          retryAfterSeconds: retryAfter,
        );
      case 503:
        return ApiException(
          message: 'Service temporairement indisponible.',
          statusCode: status,
        );
      default:
        return ApiException(
          message: 'Erreur serveur ($status). Réessayez plus tard.',
          statusCode: status,
        );
    }
  }

  @override
  String toString() => message;
}

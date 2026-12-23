import 'package:dio/dio.dart';
import 'package:edugabon_flutter/core/errors/api_exception.dart';
import 'package:edugabon_flutter/shared/utils/formatters.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('ApiException', () {
    test('extrait Retry-After sur 429', () {
      final req = RequestOptions(path: '/api/auth/login');
      final err = DioException(
        requestOptions: req,
        response: Response<dynamic>(
          requestOptions: req,
          statusCode: 429,
          headers: Headers.fromMap({
            'retry-after': ['45'],
          }),
          data: {'error': 'Trop de tentatives.'},
        ),
      );

      final parsed = ApiException.fromDio(err);
      expect(parsed.isRateLimited, isTrue);
      expect(parsed.retryAfterSeconds, 45);
      expect(parsed.message, 'Trop de tentatives.');
    });

    test('identifie une perte réseau', () {
      final req = RequestOptions(path: '/api/health');
      final err = DioException(requestOptions: req);
      final parsed = ApiException.fromDio(err);
      expect(parsed.isNetworkError, isTrue);
    });
  });

  group('Formatters', () {
    test('mentionForAverage respecte les seuils EduGabon', () {
      expect(mentionForAverage(16.5), 'Excellent');
      expect(mentionForAverage(14.0), 'Très bien');
      expect(mentionForAverage(12.2), 'Bien');
      expect(mentionForAverage(10.0), 'Assez bien');
      expect(mentionForAverage(8.5), 'Insuffisant');
      expect(mentionForAverage(5.0), 'Faible');
    });

    test('sanitizeCsvCell neutralise les formules tableur', () {
      expect(sanitizeCsvCell('=SUM(A1:A2)'), "'=SUM(A1:A2)");
      expect(sanitizeCsvCell('Libreville'), 'Libreville');
    });
  });
}

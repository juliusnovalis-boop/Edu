import 'package:dio/dio.dart';
import 'package:edugabon_flutter/config/app_config.dart';
import 'package:edugabon_flutter/core/network/dio_client.dart';
import 'package:edugabon_flutter/core/network/providers.dart';
import 'package:edugabon_flutter/features/qr/qr_attendance_page.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

class _FakeDioClient extends EduDioClient {
  @override
  Future<Response<T>> get<T>(
    String path, {
    Map<String, dynamic>? queryParameters,
  }) async {
    return Response<T>(
      requestOptions: RequestOptions(path: path),
      statusCode: 200,
      data: <String, dynamic>{'sessions': <dynamic>[]} as T,
    );
  }
}

void main() {
  test('AppConfig verrouille caméra QR OFF et extensions CSV/TSV', () {
    expect(AppConfig.qrCameraEnabled, isFalse);
    expect(AppConfig.allowedImportExtensions, ['csv', 'tsv']);
  });

  testWidgets('QrAttendancePage affiche le bandeau caméra désactivée', (tester) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          dioClientProvider.overrideWithValue(_FakeDioClient()),
        ],
        child: const MaterialApp(
          home: Scaffold(body: QrAttendancePage()),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.textContaining('Caméra QR désactivée'), findsOneWidget);
  });
}

import 'package:edugabon_flutter/config/app_config.dart';
import 'package:edugabon_flutter/features/qr/qr_attendance_page.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('AppConfig verrouille caméra QR OFF et extensions CSV/TSV', () {
    expect(AppConfig.qrCameraEnabled, isFalse);
    expect(AppConfig.allowedImportExtensions, ['csv', 'tsv']);
  });

  testWidgets('QrAttendancePage affiche le bandeau caméra désactivée', (tester) async {
    await tester.pumpWidget(
      const ProviderScope(
        child: MaterialApp(
          home: Scaffold(body: QrAttendancePage()),
        ),
      ),
    );

    expect(find.textContaining('Caméra QR désactivée'), findsOneWidget);
  });
}

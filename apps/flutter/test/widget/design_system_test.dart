import 'package:edugabon_flutter/core/design_system/edugabon_brand.dart';
import 'package:edugabon_flutter/core/design_system/edugabon_colors.dart';
import 'package:edugabon_flutter/core/design_system/edugabon_theme.dart';
import 'package:edugabon_flutter/shared/widgets/status_views.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('EduGabon palette et marque conformes', (tester) async {
    expect(EduGabonColors.ink, const Color(0xFF12355B));
    expect(EduGabonColors.emerald, const Color(0xFF0E8F6E));
    expect(EduGabonColors.yellow, const Color(0xFFF4C542));
    expect(EduGabonColors.ivory, const Color(0xFFF7F3EA));

    await tester.pumpWidget(
      MaterialApp(
        theme: EduGabonTheme.light(),
        home: const Scaffold(
          body: Column(
            children: [
              EduGabonBrand(),
              EduStatCard(label: 'Élèves', value: '124', icon: Icons.people),
            ],
          ),
        ),
      ),
    );

    expect(find.text('EduGabon'), findsOneWidget);
    expect(find.text('Gestion Scolaire'), findsOneWidget);
    expect(find.text('124'), findsOneWidget);
  });
}

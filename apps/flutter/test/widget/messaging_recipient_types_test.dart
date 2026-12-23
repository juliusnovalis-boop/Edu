import 'package:edugabon_flutter/core/auth/auth_repository.dart';
import 'package:edugabon_flutter/core/auth/session_model.dart';
import 'package:edugabon_flutter/core/data/generic_data_repository.dart';
import 'package:edugabon_flutter/core/network/dio_client.dart';
import 'package:edugabon_flutter/core/network/providers.dart';
import 'package:edugabon_flutter/core/platform/session_storage.dart';
import 'package:edugabon_flutter/features/messaging/messaging_page.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

class _FakeAuthRepository extends AuthRepository {
  _FakeAuthRepository(this._user) : super(EduDioClient(), SessionTokenStorage());

  final SessionUser _user;

  @override
  Future<SessionUser?> fetchSession() async => _user;
}

class _CapturingGenericDataRepository extends GenericDataRepository {
  _CapturingGenericDataRepository() : super(EduDioClient());

  String? lastTable;
  Map<String, dynamic>? lastPayload;

  @override
  Future<List<Map<String, dynamic>>> list(
    String table, {
    Map<String, dynamic>? query,
  }) async {
    return const <Map<String, dynamic>>[];
  }

  @override
  Future<Map<String, dynamic>> create(
    String table,
    Map<String, dynamic> payload,
  ) async {
    lastTable = table;
    lastPayload = Map<String, dynamic>.from(payload);
    return <String, dynamic>{'id': 'mock-msg-id', ...payload};
  }
}

void main() {
  test('T19-FLUTTER-01 : recipient_type aligné exactement sur le contrat API serveur', () {
    expect(kMessageRecipientTypes, ['student', 'parent', 'teacher']);
    expect(kMessageRecipientTypes.contains('ADMIN'), isFalse);
    expect(kMessageRecipientTypes.contains('admin'), isFalse);
    expect(kMessageRecipientTypes.contains('STUDENT'), isFalse);
    expect(kMessageRecipientTypes.contains('PARENT'), isFalse);
    expect(kMessageRecipientTypes.contains('TEACHER'), isFalse);

    expect(kMessageRecipientLabels['student'], 'Élève');
    expect(kMessageRecipientLabels['parent'], 'Parent');
    expect(kMessageRecipientLabels['teacher'], 'Enseignant');
    expect(kMessageRecipientLabels.containsKey('ADMIN'), isFalse);
    expect(messageRecipientLabel('student'), 'Élève');
    expect(messageRecipientLabel('parent'), 'Parent');
    expect(messageRecipientLabel('teacher'), 'Enseignant');
  });

  testWidgets('T19-FLUTTER-01 : le formulaire affiche Élève/Parent/Enseignant sans ADMIN et sérialise en minuscules', (tester) async {
    tester.view.physicalSize = const Size(1440, 1000);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    final adminUser = SessionUser.fromJson(const {
      'userId': 'demo-usr-adm',
      'loginId': 'EDU-GSSE-ADM',
      'name': 'Admin Démo',
      'role': 'ADMIN',
      'status': 'ACTIVE',
      'schoolId': 'est-demo-lbv',
      'permissions': ['communication.use'],
    });
    final repo = _CapturingGenericDataRepository();

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          authRepositoryProvider.overrideWithValue(_FakeAuthRepository(adminUser)),
          genericDataRepoProvider.overrideWithValue(repo),
        ],
        child: const MaterialApp(
          home: Scaffold(body: MessagingPage()),
        ),
      ),
    );
    await tester.pumpAndSettle();

    // Test unitaire widget (distinct du test E2E API réel) pour chacune des 3 valeurs autorisées.
    const cases = <String, String>{
      'Élève': 'student',
      'Parent': 'parent',
      'Enseignant': 'teacher',
    };

    for (final entry in cases.entries) {
      final addButton = find.text('Ajouter');
      await tester.ensureVisible(addButton);
      await tester.tap(addButton);
      await tester.pumpAndSettle();

      // Vérifie que les valeurs internes du Dropdown sont exactement student/parent/teacher (sans ADMIN).
      final dropdownFinder = find.byType(DropdownButton<String>);
      expect(dropdownFinder, findsOneWidget);
      final dropdown = tester.widget<DropdownButton<String>>(dropdownFinder);
      final rawValues = (dropdown.items ?? const <DropdownMenuItem<String>>[])
          .map((item) => item.value)
          .toList();
      expect(rawValues, ['student', 'parent', 'teacher']);
      expect(rawValues.contains('ADMIN'), isFalse);

      // Remplit les champs obligatoires.
      await tester.enterText(find.widgetWithText(TextFormField, 'ID destinataire'), 'dest-1');
      await tester.enterText(find.widgetWithText(TextFormField, 'Objet'), 'Objet test');
      await tester.enterText(find.widgetWithText(TextFormField, 'Message'), 'Contenu test');

      // Ouvre le sélecteur et sélectionne le libellé français.
      await tester.tap(dropdownFinder);
      await tester.pumpAndSettle();

      expect(find.text('ADMIN'), findsNothing);
      expect(find.text('STUDENT'), findsNothing);
      expect(find.text('PARENT'), findsNothing);
      expect(find.text('TEACHER'), findsNothing);
      expect(find.text('Élève'), findsWidgets);
      expect(find.text('Parent'), findsWidgets);
      expect(find.text('Enseignant'), findsWidgets);

      final option = find.text(entry.key).last;
      await tester.tap(option);
      await tester.pumpAndSettle();

      await tester.tap(find.text('Créer'));
      await tester.pumpAndSettle();

      expect(repo.lastTable, 'messages');
      expect(repo.lastPayload?['recipient_type'], entry.value);
    }
  });
}

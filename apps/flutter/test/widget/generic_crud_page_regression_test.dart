import 'package:edugabon_flutter/core/auth/auth_repository.dart';
import 'package:edugabon_flutter/core/auth/session_model.dart';
import 'package:edugabon_flutter/core/data/generic_data_repository.dart';
import 'package:edugabon_flutter/core/network/dio_client.dart';
import 'package:edugabon_flutter/core/network/providers.dart';
import 'package:edugabon_flutter/core/platform/session_storage.dart';
import 'package:edugabon_flutter/features/attendance/attendance_page.dart';
import 'package:edugabon_flutter/features/classes/classes_page.dart';
import 'package:edugabon_flutter/features/payments/payments_page.dart';
import 'package:edugabon_flutter/features/subjects/subjects_page.dart';
import 'package:edugabon_flutter/shared/widgets/generic_crud_page.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

class _FakeAuthRepository extends AuthRepository {
  _FakeAuthRepository(this._user) : super(EduDioClient(), SessionTokenStorage());

  final SessionUser _user;

  @override
  Future<SessionUser?> fetchSession() async => _user;
}

class _FakeGenericDataRepository extends GenericDataRepository {
  _FakeGenericDataRepository(this.rows) : super(EduDioClient());

  final List<Map<String, dynamic>> rows;
  int createCalls = 0;
  int updateCalls = 0;
  String? lastTable;
  String? lastUpdatedId;
  Map<String, dynamic>? lastPayload;

  @override
  Future<List<Map<String, dynamic>>> list(
    String table, {
    Map<String, dynamic>? query,
  }) async {
    return rows;
  }

  @override
  Future<Map<String, dynamic>> create(
    String table,
    Map<String, dynamic> payload,
  ) async {
    createCalls++;
    lastTable = table;
    lastPayload = Map<String, dynamic>.from(payload);
    return <String, dynamic>{'id': 'created-1', ...payload};
  }

  @override
  Future<Map<String, dynamic>> update(
    String table,
    String id,
    Map<String, dynamic> payload,
  ) async {
    updateCalls++;
    lastTable = table;
    lastUpdatedId = id;
    lastPayload = Map<String, dynamic>.from(payload);
    return <String, dynamic>{'id': id, ...payload};
  }
}

SessionUser _adminUser() => SessionUser.fromJson(const {
      'userId': 'demo-usr-adm',
      'loginId': 'EDU-GSSE-ADM',
      'name': 'Admin Démo',
      'role': 'ADMIN',
      'status': 'ACTIVE',
      'schoolId': 'est-demo-lbv',
      'permissions': [
        'classes.create',
        'subjects.manage',
        'attendance.manage',
        'payments.manage',
        'communication.use',
      ],
    });

void _useDesktopViewport(WidgetTester tester) {
  tester.view.physicalSize = const Size(1440, 1000);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
}

Widget _wrapWithProviders(Widget child, _FakeGenericDataRepository repo) {
  return ProviderScope(
    overrides: [
      authRepositoryProvider.overrideWithValue(_FakeAuthRepository(_adminUser())),
      genericDataRepoProvider.overrideWithValue(repo),
    ],
    child: MaterialApp(home: Scaffold(body: child)),
  );
}

void main() {
  testWidgets(
    'GCR-01/02/03/08/09 : ouverture création, saisie texte, Annuler, fermeture Échap & clic extérieur pendant animation sans exception',
    (tester) async {
      _useDesktopViewport(tester);
      final repo = _FakeGenericDataRepository(const []);
      await tester.pumpWidget(
        _wrapWithProviders(
          GenericCrudPage(
            title: 'Test CRUD',
            subtitle: 'Audit GCR',
            table: 'test_items',
            canWrite: true,
            fields: const [
              CrudFieldSpec(key: 'title', label: 'Titre', required: true),
              CrudFieldSpec(key: 'note', label: 'Note optionnelle'),
              CrudFieldSpec(key: 'score', label: 'Score', isNumber: true, initialValue: '10'),
              CrudFieldSpec(
                key: 'kind',
                label: 'Catégorie',
                options: ['alpha', 'beta'],
              ),
            ],
            titleBuilder: (r) => (r['title'] ?? '').toString(),
            subtitleBuilder: (r) => (r['note'] ?? '').toString(),
          ),
          repo,
        ),
      );
      await tester.pumpAndSettle();

      // GCR-01 : ouvrir le dialogue de création
      await tester.tap(find.text('Ajouter'));
      await tester.pumpAndSettle();
      expect(find.text('Ajouter — Test CRUD'), findsOneWidget);

      // GCR-02 : remplir les champs texte
      await tester.enterText(find.widgetWithText(TextFormField, 'Titre'), 'Brouillon');
      await tester.enterText(find.widgetWithText(TextFormField, 'Note optionnelle'), 'Texte libre');

      // GCR-03 : fermer avec Annuler (aucun create appelé)
      await tester.tap(find.text('Annuler'));
      await tester.pump(const Duration(milliseconds: 50)); // GCR-08 : milieu d'animation
      await tester.pumpAndSettle();
      expect(find.text('Ajouter — Test CRUD'), findsNothing);
      expect(repo.createCalls, 0);
      expect(tester.takeException(), isNull); // GCR-09

      // Rouvrir et fermer via Échap pendant l'animation
      await tester.tap(find.text('Ajouter'));
      await tester.pumpAndSettle();
      await tester.enterText(find.widgetWithText(TextFormField, 'Titre'), 'Échap test');
      await tester.sendKeyEvent(LogicalKeyboardKey.escape);
      await tester.pump(const Duration(milliseconds: 40));
      await tester.pumpAndSettle();
      expect(find.text('Ajouter — Test CRUD'), findsNothing);
      expect(repo.createCalls, 0);
      expect(tester.takeException(), isNull);

      // Rouvrir et fermer via clic extérieur (barrier dismiss)
      await tester.tap(find.text('Ajouter'));
      await tester.pumpAndSettle();
      await tester.tapAt(const Offset(10, 10));
      await tester.pump(const Duration(milliseconds: 40));
      await tester.pumpAndSettle();
      expect(find.text('Ajouter — Test CRUD'), findsNothing);
      expect(repo.createCalls, 0);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'GCR-04/07/08/09/10 : validation, conservation des valeurs après erreur, création valide (nombre virgule + optionnel null) et fermeture animée',
    (tester) async {
      _useDesktopViewport(tester);
      final repo = _FakeGenericDataRepository(const []);
      await tester.pumpWidget(
        _wrapWithProviders(
          GenericCrudPage(
            title: 'Test Validation',
            subtitle: 'Audit GCR',
            table: 'test_items',
            canWrite: true,
            fields: const [
              CrudFieldSpec(key: 'title', label: 'Titre', required: true),
              CrudFieldSpec(key: 'note', label: 'Note optionnelle'),
              CrudFieldSpec(key: 'score', label: 'Score', isNumber: true, initialValue: '10'),
              CrudFieldSpec(
                key: 'kind',
                label: 'Catégorie',
                options: ['alpha', 'beta'], // optionLabels == null (GCR-10)
              ),
            ],
            titleBuilder: (r) => (r['title'] ?? '').toString(),
            subtitleBuilder: (r) => (r['note'] ?? '').toString(),
          ),
          repo,
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.text('Ajouter'));
      await tester.pumpAndSettle();

      // GCR-10 : vérifie qu'un champ déroulant sans optionLabels affiche la valeur brute
      expect(find.text('alpha'), findsOneWidget);

      // GCR-07 : soumission avec titre vide et nombre invalide -> erreurs affichées, valeurs conservées
      await tester.enterText(find.widgetWithText(TextFormField, 'Note optionnelle'), 'Conservé');
      await tester.enterText(find.widgetWithText(TextFormField, 'Score'), 'abc');
      await tester.tap(find.text('Créer'));
      await tester.pumpAndSettle();

      expect(find.text('Champ requis'), findsOneWidget);
      expect(find.text('Nombre invalide'), findsOneWidget);
      expect(find.text('Conservé'), findsOneWidget);
      expect(find.text('abc'), findsOneWidget);
      expect(repo.createCalls, 0);

      // Correction des champs puis validation réussie (virgule décimale -> double)
      await tester.enterText(find.widgetWithText(TextFormField, 'Titre'), 'Élément validé');
      await tester.enterText(find.widgetWithText(TextFormField, 'Note optionnelle'), '');
      await tester.enterText(find.widgetWithText(TextFormField, 'Score'), '12,5');

      await tester.tap(find.text('Créer'));
      await tester.pump(const Duration(milliseconds: 50)); // GCR-08 : fermeture en cours
      await tester.pumpAndSettle();

      // GCR-04 / GCR-09 : dialogue fermé, aucune exception, payload exact transmis
      expect(find.text('Ajouter — Test Validation'), findsNothing);
      expect(tester.takeException(), isNull);
      expect(repo.createCalls, 1);
      expect(repo.lastTable, 'test_items');
      expect(repo.lastPayload, {
        'title': 'Élément validé',
        'note': null,
        'score': 12.5,
        'kind': 'alpha',
      });
    },
  );

  testWidgets(
    'GCR-05/06/11/12 : dialogue modification prérempli, optionLabels actif et valeur brute API distincte du libellé affiché',
    (tester) async {
      _useDesktopViewport(tester);
      final repo = _FakeGenericDataRepository(const [
        {
          'id': 'row-42',
          'title': 'Titre initial',
          'note': 'Ancienne note',
          'role_code': 'parent',
        },
      ]);
      await tester.pumpWidget(
        _wrapWithProviders(
          GenericCrudPage(
            title: 'Test Labels',
            subtitle: 'Audit GCR',
            table: 'messages',
            canWrite: true,
            fields: const [
              CrudFieldSpec(key: 'title', label: 'Titre', required: true),
              CrudFieldSpec(key: 'note', label: 'Note'),
              CrudFieldSpec(
                key: 'role_code',
                label: 'Destinataire',
                options: ['student', 'parent', 'teacher'],
                optionLabels: {
                  'student': 'Élève',
                  'parent': 'Parent',
                  'teacher': 'Enseignant',
                },
              ),
            ],
            titleBuilder: (r) => (r['title'] ?? '').toString(),
            subtitleBuilder: (r) => (r['note'] ?? '').toString(),
          ),
          repo,
        ),
      );
      await tester.pumpAndSettle();

      // GCR-05 : ouvrir le dialogue de modification
      await tester.tap(find.byTooltip('Modifier'));
      await tester.pumpAndSettle();
      expect(find.text('Modifier — Test Labels'), findsOneWidget);

      // GCR-06 : vérifier le préremplissage des champs DANS le dialogue
      final dialog = find.byType(AlertDialog);
      expect(find.descendant(of: dialog, matching: find.text('Titre initial')), findsOneWidget);
      expect(find.descendant(of: dialog, matching: find.text('Ancienne note')), findsOneWidget);
      // GCR-11 : libellé français affiché (pas 'parent')
      expect(find.descendant(of: dialog, matching: find.text('Parent')), findsOneWidget);

      // Changer 'Parent' -> 'Enseignant' et modifier le titre
      await tester.tap(find.byType(DropdownButton<String>));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Enseignant').last);
      await tester.pumpAndSettle();
      await tester.enterText(find.widgetWithText(TextFormField, 'Titre'), 'Titre modifié');

      await tester.tap(find.text('Enregistrer'));
      await tester.pump(const Duration(milliseconds: 50));
      await tester.pumpAndSettle();

      // GCR-12 : valeur brute 'teacher' envoyée au dépôt (et NON 'Enseignant')
      expect(tester.takeException(), isNull);
      expect(repo.updateCalls, 1);
      expect(repo.lastUpdatedId, 'row-42');
      expect(repo.lastPayload, {
        'title': 'Titre modifié',
        'note': 'Ancienne note',
        'role_code': 'teacher',
      });
    },
  );

  testWidgets(
    'GCR-13 : modules réels sans optionLabels (Classes, Matières, Présences, Paiements) conservent leurs payloads exacts',
    (tester) async {
      _useDesktopViewport(tester);

      // 1) ClassesPage — dropdown level sans optionLabels
      final classesRepo = _FakeGenericDataRepository(const []);
      await tester.pumpWidget(_wrapWithProviders(const ClassesPage(), classesRepo));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Ajouter'));
      await tester.pumpAndSettle();
      await tester.enterText(find.widgetWithText(TextFormField, 'Nom de la classe'), '6e A');
      await tester.tap(find.byType(DropdownButton<String>));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Collège').last);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Créer'));
      await tester.pumpAndSettle();
      expect(classesRepo.lastTable, 'classes');
      expect(classesRepo.lastPayload?['name'], '6e A');
      expect(classesRepo.lastPayload?['level'], 'Collège');
      expect(classesRepo.lastPayload?['capacity'], 35.0);
      expect(classesRepo.lastPayload?['room'], isNull);

      // 2) SubjectsPage — champ nombre obligatoire + initialValue couleur
      final subjectsRepo = _FakeGenericDataRepository(const []);
      await tester.pumpWidget(_wrapWithProviders(const SubjectsPage(), subjectsRepo));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Ajouter'));
      await tester.pumpAndSettle();
      await tester.enterText(find.widgetWithText(TextFormField, 'Nom de la matière'), 'Physique');
      await tester.enterText(find.widgetWithText(TextFormField, 'Coefficient'), '3');
      await tester.tap(find.text('Créer'));
      await tester.pumpAndSettle();
      expect(subjectsRepo.lastTable, 'subjects');
      expect(subjectsRepo.lastPayload?['name'], 'Physique');
      expect(subjectsRepo.lastPayload?['coefficient'], 3.0);
      expect(subjectsRepo.lastPayload?['color'], '#12355B');

      // 3) AttendancePage — dropdown status sans optionLabels ('present')
      final attRepo = _FakeGenericDataRepository(const []);
      await tester.pumpWidget(_wrapWithProviders(const AttendancePage(), attRepo));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Ajouter'));
      await tester.pumpAndSettle();
      expect(find.text('present'), findsOneWidget);
      await tester.enterText(find.widgetWithText(TextFormField, 'ID élève'), 'stu-1');
      await tester.enterText(find.widgetWithText(TextFormField, 'Date (AAAA-MM-JJ)'), '2026-12-20');
      await tester.tap(find.text('Créer'));
      await tester.pumpAndSettle();
      expect(attRepo.lastTable, 'attendance');
      expect(attRepo.lastPayload?['student_id'], 'stu-1');
      expect(attRepo.lastPayload?['status'], 'present');

      // 4) PaymentsPage — plusieurs dropdowns sans optionLabels ('scolarite', 'especes', 'paye')
      final payRepo = _FakeGenericDataRepository(const []);
      await tester.pumpWidget(_wrapWithProviders(const PaymentsPage(), payRepo));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Ajouter'));
      await tester.pumpAndSettle();
      await tester.enterText(find.widgetWithText(TextFormField, 'ID élève'), 'stu-1');
      await tester.enterText(find.widgetWithText(TextFormField, 'Montant (FCFA)'), '50000');
      await tester.enterText(find.widgetWithText(TextFormField, 'Date (AAAA-MM-JJ)'), '2026-12-20');
      await tester.tap(find.text('Créer'));
      await tester.pumpAndSettle();
      expect(payRepo.lastTable, 'payments');
      expect(payRepo.lastPayload?['amount'], 50000.0);
      expect(payRepo.lastPayload?['type'], 'scolarite');
      expect(payRepo.lastPayload?['method'], 'especes');
      expect(payRepo.lastPayload?['status'], 'paye');
    },
  );
}

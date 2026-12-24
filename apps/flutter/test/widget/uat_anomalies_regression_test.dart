import 'package:dio/dio.dart';
import 'package:edugabon_flutter/app.dart';
import 'package:edugabon_flutter/core/auth/auth_repository.dart';
import 'package:edugabon_flutter/core/auth/session_model.dart';
import 'package:edugabon_flutter/core/data/generic_data_repository.dart';
import 'package:edugabon_flutter/core/network/dio_client.dart';
import 'package:edugabon_flutter/core/network/providers.dart';
import 'package:edugabon_flutter/core/platform/session_storage.dart';
import 'package:edugabon_flutter/features/dashboard/dashboard_page.dart';
import 'package:edugabon_flutter/routing/app_router.dart';
import 'package:edugabon_flutter/routing/app_shell.dart';
import 'package:edugabon_flutter/shared/widgets/generic_crud_page.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

SessionUser _userFor(EduRole role) {
  return SessionUser(
    userId: 'u-${role.wireValue.toLowerCase()}',
    loginId: 'EDU-${role.wireValue}',
    name: 'Test ${role.displayLabel}',
    role: role,
    status: 'active',
    isSuperAdmin: role == EduRole.superAdmin,
    permissions: const <String>['communication.use'],
    environment: 'demo',
  );
}

class _CountingAuthRepo extends AuthRepository {
  _CountingAuthRepo(this._current) : super(EduDioClient(), SessionTokenStorage());

  SessionUser? _current;
  int logoutCalls = 0;

  @override
  Future<SessionUser?> fetchSession() async => _current;

  @override
  Future<SessionUser> login({
    required String identifier,
    required String password,
  }) async {
    _current = _userFor(EduRole.admin);
    return _current!;
  }

  @override
  Future<void> logout() async {
    logoutCalls++;
    _current = null;
  }
}

class _CountingDataRepo extends GenericDataRepository {
  _CountingDataRepo({List<Map<String, dynamic>>? initialRows})
      : rows = List<Map<String, dynamic>>.from(initialRows ?? const []),
        super(EduDioClient());

  final List<Map<String, dynamic>> rows;
  final List<String> listedTables = <String>[];
  final List<String> deletedIds = <String>[];

  @override
  Future<List<Map<String, dynamic>>> list(
    String table, {
    Map<String, dynamic>? query,
  }) async {
    listedTables.add(table);
    return rows;
  }

  @override
  Future<void> delete(String table, String id) async {
    deletedIds.add(id);
    rows.removeWhere((r) => (r['id'] ?? '').toString() == id);
  }
}

class _CountingDioClient extends EduDioClient {
  final List<String> getPaths = <String>[];

  @override
  Future<Response<T>> get<T>(
    String path, {
    Map<String, dynamic>? queryParameters,
    Options? options,
  }) async {
    getPaths.add(path);
    final dynamic payload = path == '/api/academic-years'
        ? <Map<String, dynamic>>[
            <String, dynamic>{'name': '2026-2027', 'status': 'ACTIVE'},
          ]
        : <String, dynamic>{'unread': 2};
    return Response<T>(
      data: payload as T,
      statusCode: 200,
      requestOptions: RequestOptions(path: path),
    );
  }
}

void main() {
  group('ANO-LOGOUT-401 — Cycle de vie GoRouter & zéro requête après logout', () {
    testWidgets('GoRouter reste stable et aucune requête dashboard ne part après logout', (tester) async {
      tester.view.physicalSize = const Size(1440, 900);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      final authRepo = _CountingAuthRepo(_userFor(EduRole.admin));
      final dataRepo = _CountingDataRepo();
      final dioClient = _CountingDioClient();

      final container = ProviderContainer(
        overrides: [
          authRepositoryProvider.overrideWithValue(authRepo),
          genericDataRepoProvider.overrideWithValue(dataRepo),
          dioClientProvider.overrideWithValue(dioClient),
        ],
      );
      addTearDown(container.dispose);

      final routerBefore = container.read(appRouterProvider);

      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: container,
          child: const EduGabonApp(),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Tableau de bord'), findsWidgets);
      expect(dataRepo.listedTables, isNotEmpty);

      final listsBeforeLogout = dataRepo.listedTables.length;
      final getsBeforeLogout = dioClient.getPaths.length;

      // Déconnexion réelle via le contrôleur d'auth
      await container.read(authControllerProvider.notifier).logout();
      await tester.pumpAndSettle();

      final routerAfter = container.read(appRouterProvider);
      expect(identical(routerBefore, routerAfter), isTrue);
      expect(authRepo.logoutCalls, 1);
      expect(find.text('Connexion à votre espace'), findsOneWidget);
      expect(dataRepo.listedTables.length, listsBeforeLogout);
      expect(dioClient.getPaths.length, getsBeforeLogout);

      // Accès direct à une route protégée après logout → redirigé sans requête
      routerAfter.go('/students');
      await tester.pumpAndSettle();
      expect(find.text('Connexion à votre espace'), findsOneWidget);
      expect(dataRepo.listedTables.length, listsBeforeLogout);
      expect(dioClient.getPaths.length, getsBeforeLogout);

      // Reconnexion → le dashboard fonctionne et recharge ses métriques
      await container.read(authControllerProvider.notifier).login(
            identifier: 'EDU-GSSE-ADM',
            password: 'ok',
          );
      await tester.pumpAndSettle();
      expect(find.text('Tableau de bord'), findsWidgets);
      expect(dataRepo.listedTables.length, greaterThan(listsBeforeLogout));
    });
  });

  group('ANO-DASH-QUICKBTN-RBAC — Raccourcis filtrés par rôle', () {
    test('visibleQuickActionsFor applique les droits stricts pour les 4 rôles', () {
      final adminRoutes = visibleQuickActionsFor(_userFor(EduRole.admin)).map((a) => a.route).toSet();
      final teacherRoutes = visibleQuickActionsFor(_userFor(EduRole.teacher)).map((a) => a.route).toSet();
      final parentRoutes = visibleQuickActionsFor(_userFor(EduRole.parent)).map((a) => a.route).toSet();
      final studentRoutes = visibleQuickActionsFor(_userFor(EduRole.student)).map((a) => a.route).toSet();

      expect(adminRoutes, containsAll(<String>['/students', '/qr', '/timetable', '/grades', '/report-cards', '/attendance', '/notifications']));
      expect(teacherRoutes, containsAll(<String>['/students', '/qr', '/timetable', '/grades', '/report-cards', '/attendance', '/notifications']));

      expect(parentRoutes, isNot(contains('/students')));
      expect(parentRoutes, isNot(contains('/qr')));
      expect(parentRoutes, containsAll(<String>['/timetable', '/grades', '/report-cards', '/attendance', '/notifications']));

      expect(studentRoutes, isNot(contains('/students')));
      expect(studentRoutes, isNot(contains('/qr')));
      expect(studentRoutes, containsAll(<String>['/timetable', '/grades', '/report-cards', '/attendance', '/notifications']));
      expect(visibleQuickActionsFor(null), isEmpty);
    });

    testWidgets('STUDENT ne voit ni Élèves ni Pointage QR dans Accès rapide', (tester) async {
      tester.view.physicalSize = const Size(1440, 900);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            authRepositoryProvider.overrideWithValue(_CountingAuthRepo(_userFor(EduRole.student))),
            genericDataRepoProvider.overrideWithValue(_CountingDataRepo()),
            dioClientProvider.overrideWithValue(_CountingDioClient()),
          ],
          child: const MaterialApp(home: Scaffold(body: DashboardPage())),
        ),
      );
      await tester.pumpAndSettle();

      final quickCard = find.ancestor(
        of: find.text('Accès rapide'),
        matching: find.byType(Card),
      );
      expect(find.descendant(of: quickCard, matching: find.text('Élèves')), findsNothing);
      expect(find.descendant(of: quickCard, matching: find.text('Pointage QR (HID)')), findsNothing);
      expect(find.descendant(of: quickCard, matching: find.text('Emploi du temps')), findsOneWidget);
      expect(find.descendant(of: quickCard, matching: find.text('Notes')), findsOneWidget);
    });
  });

  group('ANO-A11Y-SEMANTICS — Navigation & boutons CRUD accessibles', () {
    testWidgets('AppShell expose chaque entrée de navigation comme bouton sémantique', (tester) async {
      final handle = tester.ensureSemantics();
      try {
        tester.view.physicalSize = const Size(1440, 900);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(tester.view.resetPhysicalSize);
        addTearDown(tester.view.resetDevicePixelRatio);

        await tester.pumpWidget(
          ProviderScope(
            overrides: [
              authRepositoryProvider.overrideWithValue(_CountingAuthRepo(_userFor(EduRole.admin))),
            ],
            child: const MaterialApp(
              home: AppShell(
                location: '/dashboard',
                child: SizedBox.expand(),
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();

        for (final label in <String>['Tableau de bord', 'Établissements', 'Classes', 'Messagerie']) {
          final node = tester.getSemantics(find.bySemanticsLabel(label).first);
          expect(node.label, contains(label));
        }
      } finally {
        handle.dispose();
      }
    });

    testWidgets('GenericCrudPage expose Modifier/Supprimer <nom> distincts et ouvre la confirmation', (tester) async {
      final handle = tester.ensureSemantics();
      try {
        final dataRepo = _CountingDataRepo(
          initialRows: <Map<String, dynamic>>[
            <String, dynamic>{'id': 'cls-1', 'name': 'Classe 6e A'},
          ],
        );

        await tester.pumpWidget(
          ProviderScope(
            overrides: [
              genericDataRepoProvider.overrideWithValue(dataRepo),
            ],
            child: MaterialApp(
              home: Scaffold(
                body: GenericCrudPage(
                  title: 'Classes',
                  subtitle: 'Test a11y',
                  table: 'classes',
                  canWrite: true,
                  fields: const <CrudFieldSpec>[
                    CrudFieldSpec(key: 'name', label: 'Nom', required: true),
                  ],
                  titleBuilder: (r) => (r['name'] ?? '').toString(),
                  subtitleBuilder: (_) => 'Collège',
                ),
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();

        expect(find.bySemanticsLabel('Modifier Classe 6e A'), findsOneWidget);
        expect(find.bySemanticsLabel('Supprimer Classe 6e A'), findsOneWidget);
        expect(find.text('Ajouter'), findsOneWidget);
        expect(find.text('Actualiser'), findsOneWidget);

        await tester.tap(find.bySemanticsLabel('Supprimer Classe 6e A'));
        await tester.pumpAndSettle();

        expect(find.text('Confirmer la suppression'), findsOneWidget);
        await tester.tap(find.widgetWithText(ElevatedButton, 'Supprimer'));
        await tester.pumpAndSettle();

        expect(dataRepo.deletedIds, <String>['cls-1']);
      } finally {
        handle.dispose();
      }
    });
  });
}

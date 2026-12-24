import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../core/auth/auth_controller.dart';
import '../core/network/providers.dart';
import '../features/academic_years/academic_years_page.dart';
import '../features/attendance/attendance_page.dart';
import '../features/audit/audit_page.dart';
import '../features/auth/login_page.dart';
import '../features/classes/classes_page.dart';
import '../features/dashboard/dashboard_page.dart';
import '../features/documents/documents_page.dart';
import '../features/establishments/establishments_page.dart';
import '../features/grades/grades_page.dart';
import '../features/knowledge/knowledge_page.dart';
import '../features/messaging/messaging_page.dart';
import '../features/notifications/notifications_page.dart';
import '../features/parents/parents_page.dart';
import '../features/payments/payments_page.dart';
import '../features/qr/qr_attendance_page.dart';
import '../features/report_cards/report_cards_page.dart';
import '../features/settings/settings_page.dart';
import '../features/students/students_page.dart';
import '../features/subjects/subjects_page.dart';
import '../features/teachers/teachers_page.dart';
import '../features/timetable/timetable_page.dart';
import '../shared/widgets/status_views.dart';
import 'app_shell.dart';

class _AuthRefreshNotifier extends ChangeNotifier {
  void notify() => notifyListeners();
}

final appRouterProvider = Provider<GoRouter>((ref) {
  final refreshNotifier = _AuthRefreshNotifier();

  // Ne recrée JAMAIS GoRouter lors des transitions d'authentification (ANO-LOGOUT-401).
  // Déclenche uniquement un refresh de redirection lorsque le statut ou l'utilisateur change.
  ref.listen<AuthState>(authControllerProvider, (previous, next) {
    final prevKey = (previous?.status, previous?.user?.userId);
    final nextKey = (next.status, next.user?.userId);
    if (prevKey != nextKey) {
      refreshNotifier.notify();
    }
  });

  final router = GoRouter(
    initialLocation: '/dashboard',
    refreshListenable: refreshNotifier,
    redirect: (context, state) {
      final auth = ref.read(authControllerProvider);
      final path = state.uri.path;
      if (auth.status == AuthStatus.initializing) return null;
      if (!auth.isAuthenticated && path != '/login') return '/login';
      if (auth.isAuthenticated && path == '/login') return '/dashboard';
      return null;
    },
    routes: [
      GoRoute(
        path: '/login',
        builder: (context, state) => const LoginPage(),
      ),
      ShellRoute(
        builder: (context, state, child) => _AuthShell(
          location: state.uri.path,
          child: child,
        ),
        routes: [
          GoRoute(path: '/dashboard', builder: (_, __) => const DashboardPage()),
          GoRoute(path: '/establishments', builder: (_, __) => const EstablishmentsPage()),
          GoRoute(path: '/academic-years', builder: (_, __) => const AcademicYearsPage()),
          GoRoute(path: '/students', builder: (_, __) => const StudentsPage()),
          GoRoute(path: '/parents', builder: (_, __) => const ParentsPage()),
          GoRoute(path: '/teachers', builder: (_, __) => const TeachersPage()),
          GoRoute(path: '/classes', builder: (_, __) => const ClassesPage()),
          GoRoute(path: '/subjects', builder: (_, __) => const SubjectsPage()),
          GoRoute(path: '/timetable', builder: (_, __) => const TimetablePage()),
          GoRoute(path: '/grades', builder: (_, __) => const GradesPage()),
          GoRoute(path: '/report-cards', builder: (_, __) => const ReportCardsPage()),
          GoRoute(path: '/attendance', builder: (_, __) => const AttendancePage()),
          GoRoute(path: '/payments', builder: (_, __) => const PaymentsPage()),
          GoRoute(path: '/qr', builder: (_, __) => const QrAttendancePage()),
          GoRoute(path: '/documents', builder: (_, __) => const DocumentsPage()),
          GoRoute(path: '/notifications', builder: (_, __) => const NotificationsPage()),
          GoRoute(path: '/messaging', builder: (_, __) => const MessagingPage()),
          GoRoute(path: '/knowledge', builder: (_, __) => const KnowledgePage()),
          GoRoute(path: '/audit', builder: (_, __) => const AuditPage()),
          GoRoute(path: '/settings', builder: (_, __) => const SettingsPage()),
        ],
      ),
    ],
  );

  ref.onDispose(() {
    router.dispose();
    refreshNotifier.dispose();
  });

  return router;
});

/// Wrapper réactif qui empêche toute instanciation d'écran protégé sans session active
/// tout en garantissant la transition immédiate `initializing -> authenticated`
/// (reload F5) sans jamais recréer `GoRouter`.
class _AuthShell extends ConsumerWidget {
  const _AuthShell({
    required this.location,
    required this.child,
  });

  final String location;
  final Widget child;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final status = ref.watch(authControllerProvider.select((a) => a.status));
    if (status == AuthStatus.initializing) {
      return const EduLoadingView(message: 'Vérification de la session...');
    }
    if (status != AuthStatus.authenticated) {
      return const SizedBox.shrink();
    }
    return AppShell(location: location, child: child);
  }
}

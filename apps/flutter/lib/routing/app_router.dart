import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../core/auth/auth_controller.dart';
import '../core/network/providers.dart';
import '../features/academic_years/academic_years_page.dart';
import '../features/auth/login_page.dart';
import '../features/classes/classes_page.dart';
import '../features/dashboard/dashboard_page.dart';
import '../features/establishments/establishments_page.dart';
import '../features/parents/parents_page.dart';
import '../features/students/students_page.dart';
import '../features/subjects/subjects_page.dart';
import '../features/teachers/teachers_page.dart';
import '../features/timetable/timetable_page.dart';
import '../shared/widgets/status_views.dart';
import 'app_shell.dart';

final appRouterProvider = Provider<GoRouter>((ref) {
  final auth = ref.watch(authControllerProvider);

  return GoRouter(
    initialLocation: '/dashboard',
    redirect: (context, state) {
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
        builder: (context, state, child) {
          if (auth.status == AuthStatus.initializing) {
            return const EduLoadingView(message: 'Vérification de la session...');
          }
          return AppShell(location: state.uri.path, child: child);
        },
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
          for (final entry in kAllNavEntries.where((e) => !const {
                '/dashboard',
                '/establishments',
                '/academic-years',
                '/students',
                '/parents',
                '/teachers',
                '/classes',
                '/subjects',
                '/timetable',
              }.contains(e.route)))
            GoRoute(
              path: entry.route,
              builder: (_, __) => EduEmptyView(
                title: entry.label,
                subtitle: 'Module en cours d\'intégration.',
                icon: entry.icon,
              ),
            ),
        ],
      ),
    ],
  );
});

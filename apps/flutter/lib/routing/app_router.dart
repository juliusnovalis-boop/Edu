import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../core/auth/auth_controller.dart';
import '../core/network/providers.dart';
import '../features/auth/login_page.dart';
import '../features/dashboard/dashboard_page.dart';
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
          GoRoute(
            path: '/dashboard',
            builder: (context, state) => const DashboardPage(),
          ),
          for (final entry in kAllNavEntries.where((e) => e.route != '/dashboard'))
            GoRoute(
              path: entry.route,
              builder: (context, state) => EduEmptyView(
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

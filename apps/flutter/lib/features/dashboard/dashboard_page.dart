import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../core/design_system/edugabon_colors.dart';
import '../../core/network/providers.dart';
import '../../shared/utils/formatters.dart';
import '../../shared/widgets/status_views.dart';

class _DashboardMetrics {
  const _DashboardMetrics({
    required this.studentsCount,
    required this.classesCount,
    required this.subjectsCount,
    required this.unreadNotifications,
    required this.totalPayments,
    required this.activeYearName,
  });

  final int studentsCount;
  final int classesCount;
  final int subjectsCount;
  final int unreadNotifications;
  final double totalPayments;
  final String? activeYearName;
}

final dashboardMetricsProvider = FutureProvider.autoDispose<_DashboardMetrics>((ref) async {
  final repo = ref.watch(genericDataRepoProvider);
  final client = ref.watch(dioClientProvider);

  final results = await Future.wait([
    repo.list('students'),
    repo.list('classes'),
    repo.list('subjects'),
    repo.list('payments'),
  ]);

  String? activeYear;
  try {
    final yr = await client.get<List<dynamic>>('/api/academic-years');
    final list = yr.data ?? const [];
    for (final row in list) {
      if (row is Map && row['status'] == 'ACTIVE') {
        activeYear = (row['name'] ?? '').toString();
        break;
      }
    }
  } catch (_) {
    activeYear = null;
  }

  int unread = 0;
  try {
    final nRes = await client.get<Map<String, dynamic>>('/api/notifications');
    final raw = nRes.data?['unread'] ?? nRes.data?['unreadCount'];
    if (raw is num) unread = raw.toInt();
  } catch (_) {
    unread = 0;
  }

  final payments = results[3];
  final totalPay = payments.fold<double>(
    0,
    (sum, p) => sum + ((p['amount'] is num) ? (p['amount'] as num).toDouble() : double.tryParse('${p['amount']}') ?? 0),
  );

  return _DashboardMetrics(
    studentsCount: results[0].length,
    classesCount: results[1].length,
    subjectsCount: results[2].length,
    unreadNotifications: unread,
    totalPayments: totalPay,
    activeYearName: activeYear,
  );
});

class DashboardPage extends ConsumerWidget {
  const DashboardPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(authControllerProvider).user;
    final metrics = ref.watch(dashboardMetricsProvider);

    return SingleChildScrollView(
      padding: const EdgeInsets.all(20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          EduPageHeader(
            title: 'Tableau de bord',
            subtitle: user != null
                ? 'Bienvenue, ${user.name} (${user.role.displayLabel})'
                : 'Vue d\'ensemble de votre établissement',
            actions: [
              OutlinedButton.icon(
                onPressed: () => ref.invalidate(dashboardMetricsProvider),
                icon: const Icon(Icons.refresh, size: 18),
                label: const Text('Actualiser'),
              ),
            ],
          ),
          metrics.when(
            loading: () => const EduLoadingView(message: 'Chargement des indicateurs réels...'),
            error: (err, _) => EduErrorView(
              message: err.toString(),
              onRetry: () => ref.invalidate(dashboardMetricsProvider),
            ),
            data: (m) => Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (m.activeYearName != null) ...[
                  EduBadge(
                    label: 'Année active : ${m.activeYearName}',
                    background: EduGabonColors.emeraldSoft,
                    foreground: EduGabonColors.emerald,
                  ),
                  const SizedBox(height: 14),
                ],
                LayoutBuilder(
                  builder: (context, constraints) {
                    final cols = constraints.maxWidth >= 1000
                        ? 4
                        : constraints.maxWidth >= 600
                            ? 2
                            : 1;
                    final width = (constraints.maxWidth - (cols - 1) * 14) / cols;
                    return Wrap(
                      spacing: 14,
                      runSpacing: 14,
                      children: [
                        SizedBox(
                          width: width,
                          child: EduStatCard(
                            label: 'Élèves',
                            value: '${m.studentsCount}',
                            icon: Icons.school_outlined,
                            accent: EduGabonColors.ink,
                          ),
                        ),
                        SizedBox(
                          width: width,
                          child: EduStatCard(
                            label: 'Classes',
                            value: '${m.classesCount}',
                            icon: Icons.class_outlined,
                            accent: EduGabonColors.emerald,
                          ),
                        ),
                        SizedBox(
                          width: width,
                          child: EduStatCard(
                            label: 'Matières',
                            value: '${m.subjectsCount}',
                            icon: Icons.menu_book_outlined,
                            accent: const Color(0xFFB8860B),
                          ),
                        ),
                        SizedBox(
                          width: width,
                          child: EduStatCard(
                            label: 'Paiements enregistrés',
                            value: formatMoney(m.totalPayments),
                            icon: Icons.payments_outlined,
                            accent: EduGabonColors.emerald,
                          ),
                        ),
                      ],
                    );
                  },
                ),
                const SizedBox(height: 18),
                EduSectionCard(
                  title: 'Accès rapide',
                  subtitle: 'Raccourcis filtrés selon votre rôle (contrôle réel côté serveur)',
                  icon: Icons.bolt_outlined,
                  child: Wrap(
                    spacing: 10,
                    runSpacing: 10,
                    children: [
                      _quickBtn(context, 'Élèves', Icons.people_outline, '/students'),
                      _quickBtn(context, 'Emploi du temps', Icons.schedule, '/timetable'),
                      _quickBtn(context, 'Notes', Icons.grade_outlined, '/grades'),
                      _quickBtn(context, 'Bulletins PDF', Icons.picture_as_pdf_outlined, '/report-cards'),
                      _quickBtn(context, 'Présences', Icons.fact_check_outlined, '/attendance'),
                      _quickBtn(context, 'Pointage QR (HID)', Icons.qr_code_2, '/qr'),
                      _quickBtn(
                        context,
                        m.unreadNotifications > 0
                            ? 'Notifications (${m.unreadNotifications})'
                            : 'Notifications',
                        Icons.notifications_outlined,
                        '/notifications',
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _quickBtn(BuildContext context, String label, IconData icon, String route) {
    return OutlinedButton.icon(
      onPressed: () => context.go(route),
      icon: Icon(icon, size: 18, color: EduGabonColors.ink),
      label: Text(label),
    );
  }
}

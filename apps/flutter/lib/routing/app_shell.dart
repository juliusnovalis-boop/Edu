import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../core/auth/session_model.dart';
import '../core/design_system/edugabon_brand.dart';
import '../core/design_system/edugabon_colors.dart';
import '../core/design_system/paper_scaffold.dart';
import '../core/network/providers.dart';

class NavEntry {
  const NavEntry({
    required this.label,
    required this.route,
    required this.icon,
    this.minRole = EduRole.student,
    this.superAdminOnly = false,
  });

  final String label;
  final String route;
  final IconData icon;
  final EduRole minRole;
  final bool superAdminOnly;
}

const List<NavEntry> kAllNavEntries = <NavEntry>[
  NavEntry(label: 'Tableau de bord', route: '/dashboard', icon: Icons.dashboard_outlined),
  NavEntry(label: 'Établissements', route: '/establishments', icon: Icons.apartment_outlined, minRole: EduRole.admin),
  NavEntry(label: 'Années scolaires', route: '/academic-years', icon: Icons.calendar_month_outlined, minRole: EduRole.admin),
  NavEntry(label: 'Élèves', route: '/students', icon: Icons.school_outlined, minRole: EduRole.teacher),
  NavEntry(label: 'Parents', route: '/parents', icon: Icons.family_restroom_outlined, minRole: EduRole.admin),
  NavEntry(label: 'Enseignants', route: '/teachers', icon: Icons.badge_outlined, minRole: EduRole.admin),
  NavEntry(label: 'Classes', route: '/classes', icon: Icons.class_outlined, minRole: EduRole.teacher),
  NavEntry(label: 'Matières', route: '/subjects', icon: Icons.menu_book_outlined, minRole: EduRole.teacher),
  NavEntry(label: 'Emploi du temps', route: '/timetable', icon: Icons.schedule_outlined),
  NavEntry(label: 'Notes', route: '/grades', icon: Icons.grade_outlined),
  NavEntry(label: 'Bulletins PDF', route: '/report-cards', icon: Icons.picture_as_pdf_outlined),
  NavEntry(label: 'Présences', route: '/attendance', icon: Icons.fact_check_outlined),
  NavEntry(label: 'Paiements', route: '/payments', icon: Icons.payments_outlined, minRole: EduRole.parent),
  NavEntry(label: 'Pointage QR', route: '/qr', icon: Icons.qr_code_2_outlined, minRole: EduRole.teacher),
  NavEntry(label: 'Documents', route: '/documents', icon: Icons.description_outlined),
  NavEntry(label: 'Notifications', route: '/notifications', icon: Icons.notifications_outlined),
  NavEntry(label: 'Messagerie', route: '/messaging', icon: Icons.forum_outlined),
  NavEntry(label: 'Bibliothèque', route: '/knowledge', icon: Icons.local_library_outlined),
  NavEntry(label: 'Audit', route: '/audit', icon: Icons.history_outlined, minRole: EduRole.admin),
  NavEntry(label: 'Paramètres IA', route: '/settings', icon: Icons.settings_outlined, superAdminOnly: true),
];

List<NavEntry> visibleNavFor(SessionUser? user) {
  if (user == null) return const [];
  return kAllNavEntries.where((e) {
    if (e.superAdminOnly) return user.isSuperAdmin;
    return user.role.rank >= e.minRole.rank;
  }).toList(growable: false);
}

class AppShell extends ConsumerWidget {
  const AppShell({required this.location, required this.child, super.key});

  final String location;
  final Widget child;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(authControllerProvider).user;
    final items = visibleNavFor(user);
    final wide = MediaQuery.sizeOf(context).width >= 960;

    return Scaffold(
      appBar: AppBar(
        title: const EduGabonBrand(lightText: true),
        actions: [
          if (user != null)
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 8),
              child: Center(
                child: Text(
                  '${user.name} · ${user.role.displayLabel}',
                  style: const TextStyle(fontSize: 12, color: EduGabonColors.ivory),
                ),
              ),
            ),
          IconButton(
            tooltip: 'Se déconnecter',
            icon: const Icon(Icons.logout),
            onPressed: () => ref.read(authControllerProvider.notifier).logout(),
          ),
        ],
      ),
      drawer: wide
          ? null
          : Drawer(
              backgroundColor: EduGabonColors.ink,
              child: _SidebarList(items: items, location: location, closeDrawer: true),
            ),
      body: PaperBackground(
        // Paint le contenu de la route AVANT la barre latérale (même ordre que Scaffold.appBar)
        // afin que le BlockSemantics interne de la ModalRoute GoRouter ne masque pas
        // la navigation latérale à l'arbre d'accessibilité Flutter Web / lecteurs d'écran.
        child: Stack(
          fit: StackFit.expand,
          children: [
            Padding(
              padding: EdgeInsets.only(left: wide ? 240 : 0),
              child: child,
            ),
            if (wide)
              Positioned(
                left: 0,
                top: 0,
                bottom: 0,
                width: 240,
                child: Material(
                  color: EduGabonColors.ink,
                  child: _SidebarList(items: items, location: location, closeDrawer: false),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class _SidebarList extends StatelessWidget {
  const _SidebarList({
    required this.items,
    required this.location,
    required this.closeDrawer,
  });

  final List<NavEntry> items;
  final String location;
  final bool closeDrawer;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      container: true,
      explicitChildNodes: true,
      child: SingleChildScrollView(
        padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 8),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            for (final item in items) ...[
              Builder(
                builder: (context) {
                  final active = location == item.route || location.startsWith('${item.route}/');
                  void handleTap() {
                    if (closeDrawer) Navigator.of(context).pop();
                    context.go(item.route);
                  }

                  return Padding(
                    padding: const EdgeInsets.symmetric(vertical: 2),
                    child: Semantics(
                      container: true,
                      button: true,
                      selected: active,
                      label: item.label,
                      excludeSemantics: true,
                      onTap: handleTap,
                      child: ListTile(
                        dense: true,
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                        tileColor: active ? EduGabonColors.yellow : Colors.transparent,
                        leading: Icon(
                          item.icon,
                          size: 20,
                          color: active ? EduGabonColors.ink : EduGabonColors.ivory,
                        ),
                        title: Text(
                          item.label,
                          style: TextStyle(
                            fontSize: 13,
                            fontWeight: active ? FontWeight.w700 : FontWeight.w500,
                            color: active ? EduGabonColors.ink : EduGabonColors.ivory,
                          ),
                        ),
                        onTap: handleTap,
                      ),
                    ),
                  );
                },
              ),
            ],
          ],
        ),
      ),
    );
  }
}

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/network/providers.dart';
import '../../shared/widgets/generic_crud_page.dart';

class AttendancePage extends ConsumerWidget {
  const AttendancePage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(authControllerProvider).user;
    return GenericCrudPage(
      title: 'Présences & absences',
      subtitle: 'Pointage manuel persisté sur le backend EduGabon.',
      table: 'attendance',
      icon: Icons.fact_check_outlined,
      canWrite: user?.can('attendance.manage') ?? false,
      fields: const [
        CrudFieldSpec(key: 'student_id', label: 'ID élève', required: true),
        CrudFieldSpec(key: 'class_id', label: 'ID classe'),
        CrudFieldSpec(key: 'date', label: 'Date (AAAA-MM-JJ)', required: true),
        CrudFieldSpec(
          key: 'status',
          label: 'Statut',
          options: ['present', 'absent', 'retard', 'excuse'],
        ),
        CrudFieldSpec(key: 'reason', label: 'Motif'),
      ],
      titleBuilder: (r) => 'Élève ${r['student_id'] ?? '-'} · ${r['date'] ?? ''}',
      subtitleBuilder: (r) => 'Classe ${r['class_id'] ?? '-'}${r['reason'] != null ? ' · ${r['reason']}' : ''}',
      badgeBuilder: (r) => (r['status'] ?? '').toString(),
    );
  }
}

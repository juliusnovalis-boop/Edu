import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/network/providers.dart';
import '../../shared/widgets/generic_crud_page.dart';

class GradesPage extends ConsumerWidget {
  const GradesPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(authControllerProvider).user;
    return GenericCrudPage(
      title: 'Notes & évaluations',
      subtitle: 'Saisie et consultation des notes persistées sur le backend EduGabon.',
      table: 'grades',
      icon: Icons.grade_outlined,
      canWrite: user?.can('grades.create') ?? false,
      fields: const [
        CrudFieldSpec(key: 'student_id', label: 'ID élève', required: true),
        CrudFieldSpec(key: 'subject_id', label: 'ID matière', required: true),
        CrudFieldSpec(key: 'class_id', label: 'ID classe'),
        CrudFieldSpec(key: 'type', label: 'Type', options: ['devoir', 'composition', 'interrogation', 'tp']),
        CrudFieldSpec(key: 'value', label: 'Note', isNumber: true, required: true),
        CrudFieldSpec(key: 'max_value', label: 'Barème', isNumber: true, initialValue: '20', required: true),
        CrudFieldSpec(key: 'term', label: 'Trimestre', options: ['T1', 'T2', 'T3']),
        CrudFieldSpec(key: 'date', label: 'Date (AAAA-MM-JJ)'),
        CrudFieldSpec(key: 'appreciation', label: 'Appréciation'),
      ],
      titleBuilder: (r) => 'Note ${r['value'] ?? '-'}/${r['max_value'] ?? 20} · ${r['term'] ?? ''}',
      subtitleBuilder: (r) => 'Élève ${r['student_id'] ?? '-'} · Matière ${r['subject_id'] ?? '-'} · ${r['type'] ?? ''}',
      badgeBuilder: (r) => (r['term'] ?? '').toString(),
    );
  }
}

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/network/providers.dart';
import '../../shared/widgets/generic_crud_page.dart';

/// Emplois du temps — RÈGLE MÉTIER STRICTE :
/// - `ADMIN` / `SUPER_ADMIN` : gestion complète (CRUD).
/// - `TEACHER` / `PARENT` / `STUDENT` : **lecture seule uniquement**.
class TimetablePage extends ConsumerWidget {
  const TimetablePage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(authControllerProvider).user;
    final canManageTimetable = user?.isAdminOrAbove ?? false;

    return GenericCrudPage(
      title: 'Emploi du temps',
      subtitle: canManageTimetable
          ? 'Gestion complète des créneaux de cours (ADMIN).'
          : 'Consultation en lecture seule (modification réservée à la direction).',
      table: 'course_sessions',
      icon: Icons.schedule_outlined,
      canWrite: canManageTimetable,
      fields: const [
        CrudFieldSpec(key: 'class_id', label: 'ID classe', required: true),
        CrudFieldSpec(key: 'subject_id', label: 'ID matière', required: true),
        CrudFieldSpec(key: 'teacher_id', label: 'ID enseignant'),
        CrudFieldSpec(
          key: 'day_of_week',
          label: 'Jour',
          options: ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'],
        ),
        CrudFieldSpec(key: 'start_time', label: 'Début (HH:MM)', required: true, hint: '08:00'),
        CrudFieldSpec(key: 'end_time', label: 'Fin (HH:MM)', required: true, hint: '09:00'),
        CrudFieldSpec(key: 'room', label: 'Salle'),
      ],
      titleBuilder: (r) => '${r['day_of_week'] ?? ''} · ${r['start_time'] ?? ''}–${r['end_time'] ?? ''}',
      subtitleBuilder: (r) => 'Classe ${r['class_id'] ?? '-'} · Matière ${r['subject_id'] ?? '-'} · Salle ${r['room'] ?? '-'}',
    );
  }
}

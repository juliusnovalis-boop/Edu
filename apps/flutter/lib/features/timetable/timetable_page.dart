import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/network/providers.dart';
import '../../shared/widgets/generic_crud_page.dart';

const List<String> _kDayLabels = <String>[
  'Lundi',
  'Mardi',
  'Mercredi',
  'Jeudi',
  'Vendredi',
  'Samedi',
];

String _dayLabel(Object? raw) {
  final idx = raw is num ? raw.toInt() : int.tryParse('$raw');
  if (idx != null && idx >= 1 && idx <= _kDayLabels.length) {
    return _kDayLabels[idx - 1];
  }
  return (raw ?? '-').toString();
}

int _dayToInt(Object? raw) {
  if (raw is num) return raw.toInt();
  final idx = _kDayLabels.indexOf((raw ?? '').toString());
  if (idx >= 0) return idx + 1;
  return int.tryParse((raw ?? '').toString()) ?? 1;
}

/// Emplois du temps — RÈGLE MÉTIER STRICTE :
/// - `ADMIN` / `SUPER_ADMIN` : gestion complète (CRUD).
/// - `TEACHER` / `PARENT` / `STUDENT` : **lecture seule uniquement**.
/// Aligné sur `src/lib/server/timetable.ts` : `day_of_week` entier `1..6`.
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
          label: 'Jour (1=Lundi .. 6=Samedi)',
          options: ['1', '2', '3', '4', '5', '6'],
        ),
        CrudFieldSpec(key: 'start_time', label: 'Début (HH:MM)', required: true, hint: '08:00'),
        CrudFieldSpec(key: 'end_time', label: 'Fin (HH:MM)', required: true, hint: '09:00'),
        CrudFieldSpec(key: 'room', label: 'Salle'),
      ],
      customCreate: (ref, payload) async {
        await ref.read(genericDataRepoProvider).create('course_sessions', {
          ...payload,
          'day_of_week': _dayToInt(payload['day_of_week']),
        });
      },
      customUpdate: (ref, id, payload) async {
        await ref.read(genericDataRepoProvider).update('course_sessions', id, {
          ...payload,
          'day_of_week': _dayToInt(payload['day_of_week']),
        });
      },
      titleBuilder: (r) => '${_dayLabel(r['day_of_week'])} · ${r['start_time'] ?? ''}–${r['end_time'] ?? ''}',
      subtitleBuilder: (r) => 'Classe ${r['class_id'] ?? '-'} · Matière ${r['subject_id'] ?? '-'} · Salle ${r['room'] ?? '-'}',
    );
  }
}

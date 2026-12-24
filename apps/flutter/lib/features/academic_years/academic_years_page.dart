import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/network/providers.dart';
import '../../shared/widgets/generic_crud_page.dart';

class AcademicYearsPage extends ConsumerWidget {
  const AcademicYearsPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(authControllerProvider).user;
    return GenericCrudPage(
      title: 'Années scolaires',
      subtitle: 'Pilotage de l\'année active par établissement.',
      table: 'academic_years',
      icon: Icons.calendar_month_outlined,
      canWrite: user?.can('academic_year.manage') ?? false,
      canDelete: false,
      fields: const [
        CrudFieldSpec(key: 'name', label: 'Libellé (ex. 2026-2027)', required: true),
        CrudFieldSpec(key: 'start_date', label: 'Date début (AAAA-MM-JJ)'),
        CrudFieldSpec(key: 'end_date', label: 'Date fin (AAAA-MM-JJ)'),
        CrudFieldSpec(
          key: 'status',
          label: 'Statut',
          options: ['ACTIVE', 'ARCHIVED'],
        ),
      ],
      customLoader: (ref) async {
        final res = await ref.read(dioClientProvider).get<List<dynamic>>('/api/academic-years');
        return (res.data ?? const [])
            .whereType<Map>()
            .map((e) => Map<String, dynamic>.from(e))
            .toList(growable: false);
      },
      customCreate: (ref, payload) async {
        await ref.read(dioClientProvider).post<dynamic>('/api/academic-years', data: payload);
      },
      customUpdate: (ref, id, payload) async {
        await ref.read(dioClientProvider).put<dynamic>(
              '/api/academic-years',
              data: {'id': id, ...payload},
            );
      },
      titleBuilder: (r) => (r['name'] ?? '').toString(),
      subtitleBuilder: (r) => '${r['start_date'] ?? '-'} → ${r['end_date'] ?? '-'}',
      badgeBuilder: (r) => (r['status'] ?? '').toString(),
    );
  }
}

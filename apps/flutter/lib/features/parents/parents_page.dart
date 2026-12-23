import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/network/providers.dart';
import '../../shared/widgets/generic_crud_page.dart';

class ParentsPage extends ConsumerWidget {
  const ParentsPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(authControllerProvider).user;
    return GenericCrudPage(
      title: 'Parents & liens parent-élève',
      subtitle: 'Association vérifiée entre comptes parents et élèves de l\'établissement.',
      table: 'parent_student_links',
      icon: Icons.family_restroom_outlined,
      canWrite: user?.can('users.update') ?? false,
      fields: const [
        CrudFieldSpec(key: 'parent_user_id', label: 'ID compte parent', required: true),
        CrudFieldSpec(key: 'student_id', label: 'ID élève', required: true),
        CrudFieldSpec(
          key: 'relationship',
          label: 'Lien',
          options: ['pere', 'mere', 'tuteur', 'autre'],
        ),
      ],
      titleBuilder: (r) => 'Parent ${r['parent_user_id'] ?? '-'} → Élève ${r['student_id'] ?? '-'}',
      subtitleBuilder: (r) => 'Lien : ${r['relationship'] ?? 'tuteur'}',
      badgeBuilder: (r) => (r['status'] ?? 'ACTIVE').toString(),
    );
  }
}

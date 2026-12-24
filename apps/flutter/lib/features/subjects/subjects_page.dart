import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/network/providers.dart';
import '../../shared/widgets/generic_crud_page.dart';

class SubjectsPage extends ConsumerWidget {
  const SubjectsPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(authControllerProvider).user;
    return GenericCrudPage(
      title: 'Matières',
      subtitle: 'Référentiel des disciplines et coefficients officiels.',
      table: 'subjects',
      icon: Icons.menu_book_outlined,
      canWrite: user?.can('subjects.manage') ?? false,
      fields: const [
        CrudFieldSpec(key: 'name', label: 'Nom de la matière', required: true),
        CrudFieldSpec(key: 'code', label: 'Code', hint: 'Ex. MATH'),
        CrudFieldSpec(key: 'coefficient', label: 'Coefficient', isNumber: true, initialValue: '1', required: true),
        CrudFieldSpec(key: 'level', label: 'Niveau', hint: 'Ex. Collège/Lycée'),
        CrudFieldSpec(key: 'color', label: 'Couleur (#HEX)', initialValue: '#12355B'),
      ],
      titleBuilder: (r) => (r['name'] ?? '').toString(),
      subtitleBuilder: (r) => 'Code ${r['code'] ?? '-'} · Coef ${r['coefficient'] ?? 1} · ${r['level'] ?? 'Tous'}',
      badgeBuilder: (r) => 'Coef ${r['coefficient'] ?? 1}',
    );
  }
}

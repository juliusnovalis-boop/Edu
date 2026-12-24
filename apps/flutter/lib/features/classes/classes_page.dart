import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/network/providers.dart';
import '../../shared/widgets/generic_crud_page.dart';

class ClassesPage extends ConsumerWidget {
  const ClassesPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(authControllerProvider).user;
    return GenericCrudPage(
      title: 'Classes',
      subtitle: 'Organisation pédagogique et capacités par établissement.',
      table: 'classes',
      icon: Icons.class_outlined,
      canWrite: user?.can('classes.create') ?? false,
      fields: const [
        CrudFieldSpec(key: 'name', label: 'Nom de la classe', required: true, hint: 'Ex. 6e A'),
        CrudFieldSpec(key: 'level', label: 'Niveau', options: ['Primaire', 'Collège', 'Lycée']),
        CrudFieldSpec(key: 'capacity', label: 'Capacité', isNumber: true, initialValue: '35'),
        CrudFieldSpec(key: 'room', label: 'Salle'),
        CrudFieldSpec(key: 'main_teacher_id', label: 'ID professeur principal'),
      ],
      titleBuilder: (r) => (r['name'] ?? '').toString(),
      subtitleBuilder: (r) => '${r['level'] ?? ''} · Salle ${r['room'] ?? '-'} · Cap. ${r['capacity'] ?? '-'}',
    );
  }
}

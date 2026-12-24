import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/network/providers.dart';
import '../../shared/widgets/generic_crud_page.dart';

class TeachersPage extends ConsumerWidget {
  const TeachersPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(authControllerProvider).user;
    return GenericCrudPage(
      title: 'Enseignants',
      subtitle: 'Annuaire du corps enseignant (création via Gestion des comptes /api/auth/users).',
      table: 'teachers',
      icon: Icons.badge_outlined,
      canWrite: user?.can('users.update') ?? false,
      canDelete: user?.can('users.delete') ?? false,
      customCreate: (ref, payload) async {
        throw Exception(
          'La création d\'un enseignant nécessite un compte associé via /api/auth/users (rôle TEACHER).',
        );
      },
      fields: const [
        CrudFieldSpec(key: 'first_name', label: 'Prénom', required: true),
        CrudFieldSpec(key: 'last_name', label: 'Nom', required: true),
        CrudFieldSpec(key: 'gender', label: 'Genre', options: ['M', 'F']),
        CrudFieldSpec(key: 'email', label: 'E-mail'),
        CrudFieldSpec(key: 'phone', label: 'Téléphone'),
      ],
      customUpdate: (ref, id, payload) async {
        await ref.read(dioClientProvider).put<dynamic>(
              '/api/teachers/directory',
              data: {'id': id, ...payload},
            );
      },
      customDelete: (ref, id) async {
        await ref.read(dioClientProvider).delete<dynamic>(
              '/api/teachers/directory',
              queryParameters: {'id': id},
            );
      },
      titleBuilder: (r) => '${r['first_name'] ?? ''} ${r['last_name'] ?? ''}'.trim(),
      subtitleBuilder: (r) => [r['email'], r['phone']]
          .where((e) => e != null && e.toString().isNotEmpty)
          .join(' · '),
      badgeBuilder: (r) => (r['status'] ?? 'actif').toString(),
    );
  }
}

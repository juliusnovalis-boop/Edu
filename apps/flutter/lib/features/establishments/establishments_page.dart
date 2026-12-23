import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/network/providers.dart';
import '../../shared/widgets/generic_crud_page.dart';

class EstablishmentsPage extends ConsumerWidget {
  const EstablishmentsPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(authControllerProvider).user;
    return GenericCrudPage(
      title: 'Établissements',
      subtitle: 'Gestion multi-établissements isolée par périmètre serveur.',
      table: 'establishments',
      icon: Icons.apartment_outlined,
      canWrite: user?.isSuperAdmin == true || (user?.can('schools.manage_own') ?? false),
      canDelete: user?.isSuperAdmin == true,
      fields: const [
        CrudFieldSpec(key: 'name', label: 'Nom de l\'établissement', required: true),
        CrudFieldSpec(key: 'code', label: 'Code'),
        CrudFieldSpec(key: 'city', label: 'Ville', hint: 'Ex. Libreville'),
        CrudFieldSpec(key: 'address', label: 'Adresse'),
        CrudFieldSpec(key: 'phone', label: 'Téléphone'),
        CrudFieldSpec(key: 'email', label: 'E-mail'),
      ],
      titleBuilder: (r) => (r['name'] ?? 'Sans nom').toString(),
      subtitleBuilder: (r) => [r['city'], r['code'], r['phone']]
          .where((e) => e != null && e.toString().isNotEmpty)
          .join(' · '),
    );
  }
}

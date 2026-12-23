import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/network/providers.dart';
import '../../shared/widgets/generic_crud_page.dart';

class DocumentsPage extends ConsumerWidget {
  const DocumentsPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(authControllerProvider).user;
    return GenericCrudPage(
      title: 'Documents & modèles',
      subtitle: 'Centre documentaire numérique et archives officielles.',
      table: 'digital_documents',
      icon: Icons.description_outlined,
      canWrite: user?.can('documents.manage') ?? false,
      fields: const [
        CrudFieldSpec(key: 'title', label: 'Titre', required: true),
        CrudFieldSpec(key: 'category', label: 'Catégorie', options: ['bulletin', 'attestation', 'certificat', 'courrier', 'autre']),
        CrudFieldSpec(key: 'file_url', label: 'URL du document'),
        CrudFieldSpec(key: 'description', label: 'Description'),
      ],
      titleBuilder: (r) => (r['title'] ?? 'Document').toString(),
      subtitleBuilder: (r) => '${r['category'] ?? '-'} · ${r['created_at'] ?? ''}',
      badgeBuilder: (r) => (r['category'] ?? '').toString(),
    );
  }
}

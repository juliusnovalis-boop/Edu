import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/network/providers.dart';
import '../../shared/widgets/generic_crud_page.dart';

class KnowledgePage extends ConsumerWidget {
  const KnowledgePage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(authControllerProvider).user;
    return GenericCrudPage(
      title: 'Bibliothèque pédagogique',
      subtitle: 'Ressources réelles — aucune simulation silencieuse (HTTP 503 remonté clairement).',
      table: 'knowledge',
      icon: Icons.local_library_outlined,
      canWrite: user?.can('knowledge.manage') ?? false,
      fields: const [
        CrudFieldSpec(key: 'title', label: 'Titre', required: true),
        CrudFieldSpec(key: 'authors', label: 'Auteur(s)'),
        CrudFieldSpec(key: 'subject', label: 'Matière'),
        CrudFieldSpec(key: 'level', label: 'Niveau'),
        CrudFieldSpec(key: 'resourceType', label: 'Type', options: ['textbook', 'document', 'article', 'exercise']),
      ],
      customLoader: (ref) async {
        final res = await ref.read(dioClientProvider).get<Map<String, dynamic>>('/api/knowledge');
        final raw = res.data?['items'] ?? const [];
        return raw is List
            ? raw.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList()
            : <Map<String, dynamic>>[];
      },
      customCreate: (ref, payload) async {
        await ref.read(dioClientProvider).post<dynamic>('/api/knowledge', data: payload);
      },
      customUpdate: (ref, id, payload) async {
        await ref.read(dioClientProvider).put<dynamic>(
              '/api/knowledge',
              queryParameters: {'id': id},
              data: payload,
            );
      },
      customDelete: (ref, id) async {
        await ref.read(dioClientProvider).delete<dynamic>(
              '/api/knowledge',
              queryParameters: {'id': id},
            );
      },
      titleBuilder: (r) => (r['title'] ?? '').toString(),
      subtitleBuilder: (r) => [r['authors'], r['subject'], r['level']]
          .where((e) => e != null && e.toString().isNotEmpty)
          .join(' · '),
      badgeBuilder: (r) => (r['sourceType'] ?? '').toString(),
    );
  }
}

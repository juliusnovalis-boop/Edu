import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/network/providers.dart';
import '../../shared/widgets/status_views.dart';

final _auditProvider = FutureProvider.autoDispose<List<Map<String, dynamic>>>((ref) async {
  final res = await ref.read(dioClientProvider).get<dynamic>('/api/audit');
  final data = res.data;
  if (data is List) {
    return data.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
  }
  if (data is Map && data['logs'] is List) {
    return (data['logs'] as List).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
  }
  return const [];
});

class AuditPage extends ConsumerWidget {
  const AuditPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final logs = ref.watch(_auditProvider);
    return SingleChildScrollView(
      padding: const EdgeInsets.all(20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          EduPageHeader(
            title: 'Journal d\'audit',
            subtitle: 'Traçabilité des actions sensibles vérifiée côté serveur.',
            actions: [
              OutlinedButton.icon(
                onPressed: () => ref.invalidate(_auditProvider),
                icon: const Icon(Icons.refresh, size: 18),
                label: const Text('Actualiser'),
              ),
            ],
          ),
          logs.when(
            loading: () => const EduLoadingView(),
            error: (e, _) => EduErrorView(message: e.toString(), onRetry: () => ref.invalidate(_auditProvider)),
            data: (items) {
              if (items.isEmpty) {
                return const EduEmptyView(title: 'Aucune entrée d\'audit', icon: Icons.history);
              }
              return Card(
                child: ListView.separated(
                  shrinkWrap: true,
                  physics: const NeverScrollableScrollPhysics(),
                  itemCount: items.length,
                  separatorBuilder: (_, __) => const Divider(height: 1),
                  itemBuilder: (context, idx) {
                    final log = items[idx];
                    return ListTile(
                      leading: const Icon(Icons.shield_outlined),
                      title: Text('${log['action'] ?? '-'} (${log['result'] ?? '-'})'),
                      subtitle: Text('Rôle: ${log['actor_role'] ?? '-'} · ${log['created_at'] ?? ''}'),
                    );
                  },
                ),
              );
            },
          ),
        ],
      ),
    );
  }
}

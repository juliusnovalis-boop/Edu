import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/design_system/edugabon_colors.dart';
import '../../core/network/providers.dart';
import '../../shared/widgets/status_views.dart';

class NotificationsPage extends ConsumerStatefulWidget {
  const NotificationsPage({super.key});

  @override
  ConsumerState<NotificationsPage> createState() => _NotificationsPageState();
}

class _NotificationsPageState extends ConsumerState<NotificationsPage> {
  List<Map<String, dynamic>> _items = const [];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await ref.read(dioClientProvider).get<Map<String, dynamic>>('/api/notifications');
      final raw = res.data?['notifications'] ?? res.data?['items'] ?? const [];
      final list = raw is List
          ? raw.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList()
          : <Map<String, dynamic>>[];
      if (!mounted) return;
      setState(() {
        _items = list;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.toString();
        _loading = false;
      });
    }
  }

  Future<void> _markAllRead() async {
    try {
      await ref.read(dioClientProvider).post<dynamic>('/api/notifications/read-all');
      await _load();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(backgroundColor: EduGabonColors.danger, content: Text('Échec : $e')),
      );
    }
  }

  Future<void> _markRead(String id) async {
    try {
      await ref.read(dioClientProvider).put<dynamic>(
            '/api/notifications/$id',
            data: {'read': true},
          );
      await _load();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(backgroundColor: EduGabonColors.danger, content: Text('Échec : $e')),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          EduPageHeader(
            title: 'Notifications',
            subtitle: 'Alertes en temps réel issues de votre compte.',
            actions: [
              OutlinedButton.icon(
                onPressed: _load,
                icon: const Icon(Icons.refresh, size: 18),
                label: const Text('Actualiser'),
              ),
              ElevatedButton.icon(
                onPressed: _items.isEmpty ? null : _markAllRead,
                icon: const Icon(Icons.done_all, size: 18),
                label: const Text('Tout marquer lu'),
              ),
            ],
          ),
          if (_loading)
            const EduLoadingView()
          else if (_error != null)
            EduErrorView(message: _error!, onRetry: _load)
          else if (_items.isEmpty)
            const EduEmptyView(
              title: 'Aucune notification',
              icon: Icons.notifications_none,
            )
          else
            Card(
              child: ListView.separated(
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                itemCount: _items.length,
                separatorBuilder: (_, __) => const Divider(height: 1),
                itemBuilder: (context, idx) {
                  final n = _items[idx];
                  final isRead = n['read'] == true || n['is_read'] == true;
                  return ListTile(
                    leading: Icon(
                      isRead ? Icons.notifications_outlined : Icons.notifications_active,
                      color: isRead ? EduGabonColors.mutedForeground : EduGabonColors.emerald,
                    ),
                    title: Text(
                      (n['title'] ?? 'Notification').toString(),
                      style: TextStyle(
                        fontWeight: isRead ? FontWeight.w500 : FontWeight.w700,
                      ),
                    ),
                    subtitle: Text((n['message'] ?? n['body'] ?? '').toString()),
                    trailing: isRead
                        ? null
                        : TextButton(
                            onPressed: () => _markRead((n['id'] ?? '').toString()),
                            child: const Text('Marquer lu'),
                          ),
                  );
                },
              ),
            ),
        ],
      ),
    );
  }
}

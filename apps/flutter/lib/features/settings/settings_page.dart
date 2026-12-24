import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/design_system/edugabon_colors.dart';
import '../../core/network/providers.dart';
import '../../shared/widgets/status_views.dart';

/// Paramètres globaux & secrets IA — RÈGLE MÉTIER STRICTE :
/// Réservé exclusivement à `SUPER_ADMIN` (`GET/PUT /api/settings` renvoie 403 sinon).
class SettingsPage extends ConsumerStatefulWidget {
  const SettingsPage({super.key});

  @override
  ConsumerState<SettingsPage> createState() => _SettingsPageState();
}

class _SettingsPageState extends ConsumerState<SettingsPage> {
  Map<String, dynamic>? _settings;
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
      final res = await ref.read(dioClientProvider).get<Map<String, dynamic>>('/api/settings');
      if (!mounted) return;
      setState(() {
        _settings = res.data ?? const <String, dynamic>{};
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

  @override
  Widget build(BuildContext context) {
    final user = ref.watch(authControllerProvider).user;

    return SingleChildScrollView(
      padding: const EdgeInsets.all(20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          EduPageHeader(
            title: 'Paramètres globaux & IA',
            subtitle: 'Configuration système strictement réservée au SUPER_ADMIN.',
            actions: [
              OutlinedButton.icon(
                onPressed: _load,
                icon: const Icon(Icons.refresh, size: 18),
                label: const Text('Actualiser'),
              ),
            ],
          ),
          if (user?.isSuperAdmin != true)
            const EduErrorView(
              message: 'Accès réservé au SUPER_ADMIN. Les paramètres globaux et secrets IA sont protégés côté serveur (HTTP 403).',
            )
          else if (_loading)
            const EduLoadingView()
          else if (_error != null)
            EduErrorView(message: _error!, onRetry: _load)
          else
            EduSectionCard(
              title: 'État des paramètres serveur',
              subtitle: 'Aucun secret brut n\'est jamais affiché en clair.',
              icon: Icons.settings_outlined,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  for (final entry in (_settings ?? const <String, dynamic>{}).entries)
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 6),
                      child: Row(
                        children: [
                          Expanded(
                            child: Text(
                              entry.key,
                              style: const TextStyle(
                                fontWeight: FontWeight.w600,
                                color: EduGabonColors.ink,
                              ),
                            ),
                          ),
                          EduBadge(label: entry.value?.toString() ?? '-'),
                        ],
                      ),
                    ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}

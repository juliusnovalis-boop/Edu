import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'config/app_config.dart';
import 'core/design_system/edugabon_brand.dart';
import 'core/design_system/edugabon_colors.dart';
import 'core/design_system/edugabon_theme.dart';
import 'core/design_system/paper_scaffold.dart';
import 'core/network/dio_client.dart';
import 'core/network/health_service.dart';
import 'shared/widgets/status_views.dart';

final dioClientProvider = Provider<EduDioClient>((ref) => EduDioClient());

final healthCheckProvider = FutureProvider<BackendHealth>((ref) {
  return HealthService(ref.watch(dioClientProvider)).check();
});

class EduGabonApp extends ConsumerWidget {
  const EduGabonApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return MaterialApp(
      title: '${AppConfig.appName} — ${AppConfig.appSubtitle}',
      debugShowCheckedModeBanner: false,
      theme: EduGabonTheme.light(),
      home: const _FoundationHome(),
    );
  }
}

class _FoundationHome extends ConsumerWidget {
  const _FoundationHome();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final health = ref.watch(healthCheckProvider);

    return Scaffold(
      body: PaperBackground(
        child: SafeArea(
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 640),
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: EduSectionCard(
                  title: 'Fondations Flutter multiplateformes',
                  subtitle: 'Connecté au backend Next.js EduGabon',
                  trailing: const EduGabonBrand(compact: true),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const EduGabonBrand(),
                      const SizedBox(height: 16),
                      health.when(
                        loading: () => const EduLoadingView(
                          message: 'Vérification de /api/health...',
                        ),
                        error: (err, _) => EduErrorView(
                          message: err.toString(),
                          onRetry: () => ref.invalidate(healthCheckProvider),
                        ),
                        data: (data) => Row(
                          children: [
                            EduBadge(
                              label: data.ok ? 'API opérationnelle' : 'API dégradée',
                              background: data.ok
                                  ? EduGabonColors.emeraldSoft
                                  : EduGabonColors.dangerSoft,
                              foreground: data.ok
                                  ? EduGabonColors.emerald
                                  : EduGabonColors.danger,
                            ),
                            if (data.coreBooted != null) ...[
                              const SizedBox(width: 8),
                              EduBadge(
                                label: data.coreBooted! ? 'Noyau prêt' : 'Noyau arrêté',
                              ),
                            ],
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

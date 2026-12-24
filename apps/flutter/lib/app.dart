import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'config/app_config.dart';
import 'core/design_system/edugabon_theme.dart';
import 'routing/app_router.dart';

class EduGabonApp extends ConsumerWidget {
  const EduGabonApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final router = ref.watch(appRouterProvider);
    return MaterialApp.router(
      title: '${AppConfig.appName} — ${AppConfig.appSubtitle}',
      debugShowCheckedModeBanner: false,
      theme: EduGabonTheme.light(),
      routerConfig: router,
    );
  }
}

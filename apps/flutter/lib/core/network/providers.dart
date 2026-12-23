import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../auth/auth_controller.dart';
import '../auth/auth_repository.dart';
import '../data/generic_data_repository.dart';
import '../network/dio_client.dart';
import '../network/health_service.dart';
import '../platform/session_storage.dart';

final sessionTokenStorageProvider = Provider<SessionTokenStorage>(
  (ref) => SessionTokenStorage(),
);

final dioClientProvider = Provider<EduDioClient>((ref) {
  final storage = ref.watch(sessionTokenStorageProvider);
  return EduDioClient(
    tokenProvider: storage.readToken,
    onUnauthorized: () {
      ref.read(authControllerProvider.notifier).handleUnauthorized();
    },
  );
});

final healthServiceProvider = Provider<HealthService>(
  (ref) => HealthService(ref.watch(dioClientProvider)),
);

final authRepositoryProvider = Provider<AuthRepository>(
  (ref) => AuthRepository(
    ref.watch(dioClientProvider),
    ref.watch(sessionTokenStorageProvider),
  ),
);

final authControllerProvider =
    StateNotifierProvider<AuthController, AuthState>(
  (ref) => AuthController(ref.watch(authRepositoryProvider)),
);

final genericDataRepoProvider = Provider<GenericDataRepository>(
  (ref) => GenericDataRepository(ref.watch(dioClientProvider)),
);

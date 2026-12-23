import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../auth/auth_controller.dart';
import '../auth/auth_repository.dart';
import '../data/generic_data_repository.dart';
import '../network/dio_client.dart';
import '../network/health_service.dart';
import '../platform/session_storage.dart';

final Provider<SessionTokenStorage> sessionTokenStorageProvider =
    Provider<SessionTokenStorage>((ref) => SessionTokenStorage());

/// Compteur incrémenté sur HTTP 401 pour découpler `dioClientProvider` et
/// `authControllerProvider` sans cycle de dépendance.
final StateProvider<int> unauthorizedEventProvider =
    StateProvider<int>((ref) => 0);

final Provider<EduDioClient> dioClientProvider = Provider<EduDioClient>((ref) {
  final storage = ref.watch(sessionTokenStorageProvider);
  return EduDioClient(
    tokenProvider: storage.readToken,
    onUnauthorized: () {
      ref.read(unauthorizedEventProvider.notifier).state++;
    },
  );
});

final Provider<HealthService> healthServiceProvider = Provider<HealthService>(
  (ref) => HealthService(ref.watch(dioClientProvider)),
);

final Provider<AuthRepository> authRepositoryProvider =
    Provider<AuthRepository>(
  (ref) => AuthRepository(
    ref.watch(dioClientProvider),
    ref.watch(sessionTokenStorageProvider),
  ),
);

final StateNotifierProvider<AuthController, AuthState> authControllerProvider =
    StateNotifierProvider<AuthController, AuthState>((ref) {
  final controller = AuthController(ref.watch(authRepositoryProvider));
  ref.listen<int>(unauthorizedEventProvider, (previous, next) {
    if (previous != null && next != previous) {
      controller.handleUnauthorized();
    }
  });
  return controller;
});

final Provider<GenericDataRepository> genericDataRepoProvider =
    Provider<GenericDataRepository>(
  (ref) => GenericDataRepository(ref.watch(dioClientProvider)),
);

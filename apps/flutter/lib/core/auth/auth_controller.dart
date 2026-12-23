import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../errors/api_exception.dart';
import 'auth_repository.dart';
import 'session_model.dart';

enum AuthStatus { initializing, unauthenticated, authenticated }

class AuthState {
  const AuthState({
    required this.status,
    this.user,
    this.isSubmitting = false,
    this.errorMessage,
    this.retryAfterSeconds,
  });

  final AuthStatus status;
  final SessionUser? user;
  final bool isSubmitting;
  final String? errorMessage;
  final int? retryAfterSeconds;

  bool get isAuthenticated => status == AuthStatus.authenticated && user != null;

  AuthState copyWith({
    AuthStatus? status,
    SessionUser? user,
    bool clearUser = false,
    bool? isSubmitting,
    String? errorMessage,
    bool clearError = false,
    int? retryAfterSeconds,
    bool clearRetryAfter = false,
  }) {
    return AuthState(
      status: status ?? this.status,
      user: clearUser ? null : (user ?? this.user),
      isSubmitting: isSubmitting ?? this.isSubmitting,
      errorMessage: clearError ? null : (errorMessage ?? this.errorMessage),
      retryAfterSeconds:
          clearRetryAfter ? null : (retryAfterSeconds ?? this.retryAfterSeconds),
    );
  }
}

class AuthController extends StateNotifier<AuthState> {
  AuthController(this._repo)
      : super(const AuthState(status: AuthStatus.initializing)) {
    restoreSession();
  }

  final AuthRepository _repo;

  Future<void> restoreSession() async {
    try {
      final user = await _repo.fetchSession();
      if (user != null) {
        state = AuthState(status: AuthStatus.authenticated, user: user);
      } else {
        state = const AuthState(status: AuthStatus.unauthenticated);
      }
    } on ApiException catch (e) {
      state = AuthState(
        status: AuthStatus.unauthenticated,
        errorMessage: e.isNetworkError ? e.message : null,
      );
    }
  }

  Future<bool> login({
    required String identifier,
    required String password,
  }) async {
    state = state.copyWith(
      isSubmitting: true,
      clearError: true,
      clearRetryAfter: true,
    );
    try {
      final user = await _repo.login(identifier: identifier, password: password);
      state = AuthState(status: AuthStatus.authenticated, user: user);
      return true;
    } on ApiException catch (e) {
      state = AuthState(
        status: AuthStatus.unauthenticated,
        errorMessage: e.message,
        retryAfterSeconds: e.retryAfterSeconds,
      );
      return false;
    }
  }

  Future<void> logout() async {
    state = state.copyWith(isSubmitting: true);
    try {
      await _repo.logout();
    } finally {
      state = const AuthState(status: AuthStatus.unauthenticated);
    }
  }

  void handleUnauthorized() {
    if (state.status != AuthStatus.unauthenticated) {
      state = const AuthState(
        status: AuthStatus.unauthenticated,
        errorMessage: 'Votre session a expiré. Veuillez vous reconnecter.',
      );
    }
  }
}

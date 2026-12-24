import 'dio_client.dart';

class BackendHealth {
  const BackendHealth({
    required this.ok,
    this.coreBooted,
  });

  final bool ok;
  final bool? coreBooted;
}

class HealthService {
  const HealthService(this._client);

  final EduDioClient _client;

  Future<BackendHealth> check() async {
    final healthRes = await _client.get<Map<String, dynamic>>('/api/health');
    final ok = healthRes.data?['ok'] == true;
    bool? booted;
    try {
      final coreRes = await _client.get<Map<String, dynamic>>('/api/core/status');
      booted = coreRes.data?['booted'] == true;
    } catch (_) {
      booted = null;
    }
    return BackendHealth(ok: ok, coreBooted: booted);
  }
}

import '../network/dio_client.dart';

/// Dépôt générique typé s'appuyant sur `/api/data/[table]` et `/api/data/[table]/[id]`.
/// Toute autorisation RBAC et isolation multi-établissements est vérifiée côté serveur.
class GenericDataRepository {
  const GenericDataRepository(this._client);

  final EduDioClient _client;

  Future<List<Map<String, dynamic>>> list(
    String table, {
    Map<String, dynamic>? query,
  }) async {
    final res = await _client.get<dynamic>(
      '/api/data/$table',
      queryParameters: query,
    );
    final data = res.data;
    if (data is List) {
      return data
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .toList(growable: false);
    }
    if (data is Map && data['rows'] is List) {
      return (data['rows'] as List)
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .toList(growable: false);
    }
    return const <Map<String, dynamic>>[];
  }

  Future<Map<String, dynamic>> create(
    String table,
    Map<String, dynamic> payload,
  ) async {
    final res = await _client.post<dynamic>(
      '/api/data/$table',
      data: payload,
    );
    final data = res.data;
    if (data is Map) return Map<String, dynamic>.from(data);
    return const <String, dynamic>{};
  }

  Future<Map<String, dynamic>> update(
    String table,
    String id,
    Map<String, dynamic> payload,
  ) async {
    final res = await _client.put<dynamic>(
      '/api/data/$table/$id',
      data: payload,
    );
    final data = res.data;
    if (data is Map) return Map<String, dynamic>.from(data);
    return const <String, dynamic>{};
  }

  Future<void> delete(String table, String id) async {
    await _client.delete<dynamic>('/api/data/$table/$id');
  }
}

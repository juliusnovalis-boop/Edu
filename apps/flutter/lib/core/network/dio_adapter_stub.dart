import 'package:dio/dio.dart';

/// Configuration de l'adaptateur HTTP sur les plateformes natives (Android / iOS / Windows).
void configureDioAdapter(Dio dio) {
  // L'adaptateur IO standard de Dio gère HTTPS/TLS nativement sans cleartext forcé.
}

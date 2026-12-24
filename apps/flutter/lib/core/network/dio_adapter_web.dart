import 'package:dio/browser.dart';
import 'package:dio/dio.dart';

/// Configuration Web : active `withCredentials = true` afin que le navigateur
/// envoie et reçoive les cookies `HttpOnly` sans stocker de jeton en JS.
void configureDioAdapter(Dio dio) {
  final adapter = BrowserHttpClientAdapter()..withCredentials = true;
  dio.httpClientAdapter = adapter;
}

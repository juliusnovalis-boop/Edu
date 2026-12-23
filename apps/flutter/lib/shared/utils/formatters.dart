import 'package:intl/intl.dart';

/// Utilitaires de formatage alignés sur `src/spa/lib/types.ts`.
String formatMoney(num value) {
  final rounded = value.round();
  final fmt = NumberFormat('#,##0', 'fr_FR');
  return '${fmt.format(rounded).replaceAll(',', ' ')} FCFA';
}

/// Appréciation / mention officielle (`src/spa/lib/types.ts:641-647`).
String mentionForAverage(num avg) {
  if (avg >= 16) return 'Excellent';
  if (avg >= 14) return 'Très bien';
  if (avg >= 12) return 'Bien';
  if (avg >= 10) return 'Assez bien';
  if (avg >= 8) return 'Insuffisant';
  return 'Faible';
}

/// Neutralisation anti-injection de formules CSV/Excel (CWE-1236).
String sanitizeCsvCell(Object? raw) {
  final s = (raw ?? '').toString();
  final needsPrefix =
      s.isNotEmpty && RegExp(r'^[=+\-@\t\r]').hasMatch(s);
  final safe = needsPrefix ? "'$s" : s;
  if (RegExp(r'[";\n]').hasMatch(safe)) {
    return '"${safe.replaceAll('"', '""')}"';
  }
  return safe;
}

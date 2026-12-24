import 'package:flutter/material.dart';

/// Palette officielle EduGabon — identique à `src/app/globals.css`.
/// Ne pas altérer ces codes couleur sans validation explicite.
class EduGabonColors {
  EduGabonColors._();

  /// Bleu encre principal (`--ink`, `--primary`, `--sidebar`)
  static const Color ink = Color(0xFF12355B);

  /// Vert émeraude (`--chalk`, `--success`, `--ring`)
  static const Color emerald = Color(0xFF0E8F6E);

  /// Jaune timbre (`--stamp`, `--warning`, `--sidebar-primary`)
  static const Color yellow = Color(0xFFF4C542);

  /// Ivoire fond papier (`--kraft`, `--background`)
  static const Color ivory = Color(0xFFF7F3EA);

  /// Surface blanche chaude pour cartes / formulaires
  static const Color card = Color(0xFFFFFDF8);

  /// Bordure papier discrète
  static const Color border = Color(0xFFDCD5C5);

  /// Texte secondaire
  static const Color mutedForeground = Color(0xFF516377);

  /// Erreur critique
  static const Color danger = Color(0xFFB42318);

  /// Fond erreur doux
  static const Color dangerSoft = Color(0xFFFEE4E2);

  /// Fond succès doux
  static const Color emeraldSoft = Color(0xFFE6F4F0);

  /// Fond avertissement doux
  static const Color yellowSoft = Color(0xFFFDF4D6);

  /// Fond bleu doux
  static const Color inkSoft = Color(0xFFE8EEF5);
}

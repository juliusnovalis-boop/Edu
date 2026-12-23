import 'package:flutter/material.dart';
import 'edugabon_colors.dart';

/// Thème Material 3 fidèle à l'identité EduGabon (papier ivoire, bleu encre, émeraude, jaune).
class EduGabonTheme {
  EduGabonTheme._();

  static ThemeData light() {
    final colorScheme = ColorScheme.fromSeed(
      seedColor: EduGabonColors.ink,
      brightness: Brightness.light,
      primary: EduGabonColors.ink,
      onPrimary: EduGabonColors.ivory,
      secondary: EduGabonColors.emerald,
      onSecondary: Colors.white,
      tertiary: EduGabonColors.yellow,
      onTertiary: EduGabonColors.ink,
      surface: EduGabonColors.card,
      onSurface: EduGabonColors.ink,
      error: EduGabonColors.danger,
      onError: Colors.white,
    );

    return ThemeData(
      useMaterial3: true,
      colorScheme: colorScheme,
      scaffoldBackgroundColor: EduGabonColors.ivory,
      cardTheme: CardThemeData(
        color: EduGabonColors.card,
        elevation: 0,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(14),
          side: const BorderSide(color: EduGabonColors.border, width: 1),
        ),
      ),
      appBarTheme: const AppBarTheme(
        backgroundColor: EduGabonColors.ink,
        foregroundColor: EduGabonColors.ivory,
        elevation: 0,
        centerTitle: false,
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: Colors.white,
        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(10),
          borderSide: const BorderSide(color: EduGabonColors.border),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(10),
          borderSide: const BorderSide(color: EduGabonColors.border),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(10),
          borderSide: const BorderSide(color: EduGabonColors.emerald, width: 2),
        ),
        errorBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(10),
          borderSide: const BorderSide(color: EduGabonColors.danger),
        ),
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          backgroundColor: EduGabonColors.ink,
          foregroundColor: EduGabonColors.ivory,
          elevation: 0,
          padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 12),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(10),
          ),
          textStyle: const TextStyle(fontWeight: FontWeight.w600),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: EduGabonColors.ink,
          side: const BorderSide(color: EduGabonColors.border),
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(10),
          ),
          textStyle: const TextStyle(fontWeight: FontWeight.w600),
        ),
      ),
      chipTheme: ChipThemeData(
        backgroundColor: EduGabonColors.inkSoft,
        labelStyle: const TextStyle(
          color: EduGabonColors.ink,
          fontSize: 12,
          fontWeight: FontWeight.w600,
        ),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(8),
          side: const BorderSide(color: EduGabonColors.border),
        ),
      ),
      dividerTheme: const DividerThemeData(
        color: EduGabonColors.border,
        thickness: 1,
      ),
      navigationRailTheme: const NavigationRailThemeData(
        backgroundColor: EduGabonColors.ink,
        selectedIconTheme: IconThemeData(color: EduGabonColors.ink),
        unselectedIconTheme: IconThemeData(color: EduGabonColors.ivory),
        indicatorColor: EduGabonColors.yellow,
        selectedLabelTextStyle: TextStyle(
          color: EduGabonColors.yellow,
          fontWeight: FontWeight.w600,
          fontSize: 12,
        ),
        unselectedLabelTextStyle: TextStyle(
          color: EduGabonColors.ivory,
          fontSize: 12,
        ),
      ),
      snackBarTheme: SnackBarThemeData(
        backgroundColor: EduGabonColors.ink,
        contentTextStyle: const TextStyle(color: EduGabonColors.ivory),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
        behavior: SnackBarBehavior.floating,
      ),
    );
  }
}

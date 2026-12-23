import 'dart:convert';
import 'dart:io';
import 'package:edugabon_flutter/features/report_cards/bulletin_pdf_builder.dart';
import 'package:edugabon_flutter/features/report_cards/grade_calculator.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pdf/widgets.dart' as pw;

void main() {
  test('Bulletin PDF A4 Unicode avec DejaVu Sans et tous les accents français', () async {
    final regularBytes = File('assets/fonts/DejaVuSans.ttf').readAsBytesSync();
    final boldBytes = File('assets/fonts/DejaVuSans-Bold.ttf').readAsBytesSync();
    final theme = pw.ThemeData.withFont(
      base: pw.Font.ttf(ByteData.sublistView(regularBytes)),
      bold: pw.Font.ttf(ByteData.sublistView(boldBytes)),
    );

    // Couvre é, è, ê, ë, à, â, ù, û, ç, œ et majuscules accentuées É, È, Ê, Ë, À, Â, Ù, Û, Ç, Œ
    const lines = [
      BulletinLine(
        subject: SubjectRecord(id: 'fr', name: 'Français & Littérature œuvre', coefficient: 4),
        count: 3,
        moyenne: 15.5,
        coefficient: 4,
        points: 62.0,
        appreciation: 'Très bonne élève : progrès remarquables à l\'écrit, cœur et âme.',
      ),
      BulletinLine(
        subject: SubjectRecord(id: 'hg', name: 'Histoire-Géographie — Événements', coefficient: 2),
        count: 2,
        moyenne: 14.0,
        coefficient: 2,
        points: 28.0,
        appreciation: 'ÉCOLE MODÈLE : É È Ê Ë À Â Ù Û Ç Œ — é è ê ë à â ù û ç œ.',
      ),
    ];

    final bytes = await buildBulletinPdfBytes(
      theme: theme,
      studentFullName: 'Célestine Ndong-Mba — Noël',
      matricule: 'GSSE-2026-001',
      establishmentName: 'Groupe Scolaire Saint-Exupéry — Libreville (Démo)',
      schoolYear: '2026-2027',
      termLabel: 'Trimestre 1',
      lines: lines,
      generalAverage: weightedAverage(lines),
      rank: 1,
    );

    expect(bytes.length, greaterThan(5000));
    final header = ascii.decode(bytes.sublist(0, 5));
    expect(header, '%PDF-');

    // Vérifie l'embarquement réel d'une police TrueType / CID Unicode dans le PDF
    // (le package Dart `pdf` peut compresser/préfixer le nom en sous-ensemble FlateDecode)
    final pdfRaw = latin1.decode(bytes);
    expect(pdfRaw.contains('/Type /Font'), isTrue);
    expect(pdfRaw.contains('/Subtype /Type0') || pdfRaw.contains('DejaVu'), isTrue);
  });
}

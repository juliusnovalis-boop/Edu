import 'dart:convert';
import 'dart:io';
import 'package:edugabon_flutter/features/report_cards/bulletin_pdf_builder.dart';
import 'package:edugabon_flutter/features/report_cards/grade_calculator.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pdf/widgets.dart' as pw;

void main() {
  test('Bulletin PDF A4 Unicode avec DejaVu Sans, accents français complets et pagination', () async {
    final regularBytes = File('assets/fonts/DejaVuSans.ttf').readAsBytesSync();
    final boldBytes = File('assets/fonts/DejaVuSans-Bold.ttf').readAsBytesSync();
    final theme = pw.ThemeData.withFont(
      base: pw.Font.ttf(ByteData.sublistView(regularBytes)),
      bold: pw.Font.ttf(ByteData.sublistView(boldBytes)),
    );

    // Couvre é, è, ê, ë, à, â, ù, û, ç, œ et majuscules accentuées É, È, Ê, Ë, À, Â, Ù, Û, Ç, Œ
    final lines = <BulletinLine>[
      const BulletinLine(
        subject: SubjectRecord(id: 'fr', name: 'Français & Littérature œuvre', coefficient: 4),
        count: 3,
        moyenne: 15.5,
        coefficient: 4,
        points: 62.0,
        appreciation: 'Très bonne élève : progrès remarquables à l\'écrit, cœur et âme.',
      ),
      const BulletinLine(
        subject: SubjectRecord(id: 'hg', name: 'Histoire-Géographie — Événements', coefficient: 2),
        count: 2,
        moyenne: 14.0,
        coefficient: 2,
        points: 28.0,
        appreciation: 'ÉCOLE MODÈLE : É È Ê Ë À Â Ù Û Ç Œ — é è ê ë à â ù û ç œ.',
      ),
    ];

    final bytesUncompressed = await buildBulletinPdfBytes(
      theme: theme,
      studentFullName: 'Célestine Ndong-Mba — Noël',
      matricule: 'GSSE-2026-001',
      establishmentName: 'Groupe Scolaire Saint-Exupéry — Libreville (Démo)',
      schoolYear: '2026-2027',
      termLabel: 'Trimestre 1',
      lines: lines,
      generalAverage: weightedAverage(lines),
      rank: 1,
      compress: false,
    );

    expect(bytesUncompressed.length, greaterThan(5000), reason: 'PDF trop petit: ${bytesUncompressed.length}');
    expect(ascii.decode(bytesUncompressed.sublist(0, 5)), '%PDF-');

    final pdfRaw = latin1.decode(bytesUncompressed);
    final hasFont = RegExp(r'/Type\s*/Font').hasMatch(pdfRaw);
    final hasDejaVu = RegExp(r'dejavu', caseSensitive: false).hasMatch(pdfRaw);
    final hasToUnicode = RegExp(r'/ToUnicode').hasMatch(pdfRaw);
    final baseFonts = RegExp(r'/BaseFont\s*/([^\s/>]+)')
        .allMatches(pdfRaw)
        .map((m) => m.group(1))
        .toList();

    expect(hasFont, isTrue, reason: 'No /Type /Font found. BaseFonts=$baseFonts');
    expect(hasDejaVu, isTrue, reason: 'No DejaVu font found. BaseFonts=$baseFonts');
    expect(hasToUnicode, isTrue, reason: 'No /ToUnicode CMap found. BaseFonts=$baseFonts');

    // Vérifie la pagination multi-pages sur un bulletin volumineux (28 matières)
    final manyLines = List<BulletinLine>.generate(
      28,
      (i) => BulletinLine(
        subject: SubjectRecord(id: 's$i', name: 'Matière académique n°${i + 1} — Évaluation', coefficient: 1),
        count: 2,
        moyenne: 13.0,
        coefficient: 1,
        points: 13.0,
        appreciation: 'Résultat régulier et encourageant à poursuivre.',
      ),
    );
    final multiBytes = await buildBulletinPdfBytes(
      theme: theme,
      studentFullName: 'Étienne Mba — Pagination',
      matricule: 'GSSE-2026-099',
      establishmentName: 'Groupe Scolaire Saint-Exupéry — Libreville (Démo)',
      schoolYear: '2026-2027',
      termLabel: 'Année complète',
      lines: manyLines,
      generalAverage: 13.0,
      rank: 2,
      compress: false,
    );
    final multiRaw = latin1.decode(multiBytes);
    final pageCount = RegExp(r'/Type\s*/Page\b').allMatches(multiRaw).length;
    expect(pageCount, greaterThanOrEqualTo(2), reason: 'Expected >=2 pages, got $pageCount');
  });
}

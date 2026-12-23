import 'package:flutter/services.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import '../../shared/utils/formatters.dart';
import 'grade_calculator.dart';

/// Charge les polices Unicode libres (DejaVu Sans — licence Bitstream Vera / domaine public)
/// embarquées dans `assets/fonts/` afin de garantir le rendu fidèle des caractères français :
/// é, è, ê, ë, à, â, ù, û, ç, œ, É, È, Ê, Ë, À, Â, Ù, Û, Ç, Œ.
Future<pw.ThemeData> loadEduGabonPdfTheme() async {
  final regularData = await rootBundle.load('assets/fonts/DejaVuSans.ttf');
  final boldData = await rootBundle.load('assets/fonts/DejaVuSans-Bold.ttf');
  return pw.ThemeData.withFont(
    base: pw.Font.ttf(regularData),
    bold: pw.Font.ttf(boldData),
  );
}

/// Construit un bulletin scolaire PDF A4 paginé (`pw.MultiPage`) avec accents français complets.
Future<Uint8List> buildBulletinPdfBytes({
  required pw.ThemeData theme,
  required String studentFullName,
  required String matricule,
  required String establishmentName,
  required String schoolYear,
  required String termLabel,
  required List<BulletinLine> lines,
  required double generalAverage,
  int? rank,
  bool compress = true,
}) async {
  final pdf = pw.Document(theme: theme, compress: compress);

  pdf.addPage(
    pw.MultiPage(
      pageFormat: PdfPageFormat.a4,
      margin: const pw.EdgeInsets.all(28),
      footer: (context) => pw.Container(
        alignment: pw.Alignment.centerRight,
        padding: const pw.EdgeInsets.only(top: 8),
        child: pw.Text(
          'EduGabon — $establishmentName · Page ${context.pageNumber} / ${context.pagesCount}',
          style: const pw.TextStyle(fontSize: 9, color: PdfColors.grey700),
        ),
      ),
      build: (context) => [
        pw.Container(
          padding: const pw.EdgeInsets.all(14),
          decoration: const pw.BoxDecoration(
            color: PdfColor.fromInt(0xFF12355B),
          ),
          child: pw.Row(
            mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
            crossAxisAlignment: pw.CrossAxisAlignment.start,
            children: [
              pw.Column(
                crossAxisAlignment: pw.CrossAxisAlignment.start,
                children: [
                  pw.Text(
                    'EduGabon — Bulletin scolaire officiel',
                    style: pw.TextStyle(
                      color: PdfColors.white,
                      fontSize: 15,
                      fontWeight: pw.FontWeight.bold,
                    ),
                  ),
                  pw.SizedBox(height: 3),
                  pw.Text(
                    establishmentName,
                    style: const pw.TextStyle(
                      color: PdfColors.white,
                      fontSize: 11,
                    ),
                  ),
                ],
              ),
              pw.Column(
                crossAxisAlignment: pw.CrossAxisAlignment.end,
                children: [
                  pw.Text(
                    'Période : $termLabel',
                    style: pw.TextStyle(
                      color: const PdfColor.fromInt(0xFFF4C542),
                      fontSize: 11,
                      fontWeight: pw.FontWeight.bold,
                    ),
                  ),
                  pw.Text(
                    'Année scolaire : $schoolYear',
                    style: const pw.TextStyle(color: PdfColors.white, fontSize: 10),
                  ),
                ],
              ),
            ],
          ),
        ),
        pw.SizedBox(height: 14),
        pw.Container(
          padding: const pw.EdgeInsets.all(12),
          decoration: pw.BoxDecoration(
            color: const PdfColor.fromInt(0xFFF7F3EA),
            border: pw.Border.all(color: const PdfColor.fromInt(0xFFDCD5C5)),
          ),
          child: pw.Row(
            mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
            children: [
              pw.Column(
                crossAxisAlignment: pw.CrossAxisAlignment.start,
                children: [
                  pw.Text(
                    'Élève : $studentFullName',
                    style: pw.TextStyle(fontSize: 12, fontWeight: pw.FontWeight.bold),
                  ),
                  pw.Text(
                    'Matricule : $matricule',
                    style: const pw.TextStyle(fontSize: 10),
                  ),
                ],
              ),
              if (rank != null)
                pw.Text(
                  'Rang : #$rank',
                  style: pw.TextStyle(
                    fontSize: 12,
                    fontWeight: pw.FontWeight.bold,
                    color: const PdfColor.fromInt(0xFF0E8F6E),
                  ),
                ),
            ],
          ),
        ),
        pw.SizedBox(height: 14),
        pw.TableHelper.fromTextArray(
          headerStyle: pw.TextStyle(
            fontWeight: pw.FontWeight.bold,
            color: PdfColors.white,
            fontSize: 10,
          ),
          headerDecoration: const pw.BoxDecoration(
            color: PdfColor.fromInt(0xFF0E8F6E),
          ),
          cellStyle: const pw.TextStyle(fontSize: 9.5),
          headers: const ['Matière', 'Éval.', 'Moyenne /20', 'Coef.', 'Points', 'Appréciation'],
          data: [
            for (final l in lines)
              [
                l.subject.name,
                '${l.count}',
                l.moyenne.toStringAsFixed(2),
                l.coefficient.toStringAsFixed(1),
                l.points.toStringAsFixed(2),
                l.appreciation.isEmpty ? '—' : l.appreciation,
              ],
          ],
        ),
        pw.SizedBox(height: 16),
        pw.Container(
          padding: const pw.EdgeInsets.all(12),
          decoration: pw.BoxDecoration(
            border: pw.Border.all(color: const PdfColor.fromInt(0xFF12355B), width: 1.2),
          ),
          child: pw.Row(
            mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
            children: [
              pw.Text(
                'Moyenne générale : ${generalAverage.toStringAsFixed(2)} / 20',
                style: pw.TextStyle(fontSize: 12.5, fontWeight: pw.FontWeight.bold),
              ),
              pw.Text(
                'Mention : ${mentionForAverage(generalAverage)}',
                style: pw.TextStyle(
                  fontSize: 12,
                  fontWeight: pw.FontWeight.bold,
                  color: const PdfColor.fromInt(0xFF0E8F6E),
                ),
              ),
            ],
          ),
        ),
        pw.SizedBox(height: 18),
        pw.Text(
          'Document généré par EduGabon Gestion Scolaire — République gabonaise.',
          style: const pw.TextStyle(fontSize: 9, color: PdfColors.grey700),
        ),
      ],
    ),
  );

  return pdf.save();
}

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:printing/printing.dart';
import '../../core/design_system/edugabon_colors.dart';
import '../../core/network/providers.dart';
import '../../shared/utils/formatters.dart';
import '../../shared/widgets/status_views.dart';
import 'grade_calculator.dart';

class _ReportData {
  const _ReportData({
    required this.students,
    required this.subjects,
    required this.grades,
  });

  final List<Map<String, dynamic>> students;
  final List<SubjectRecord> subjects;
  final List<GradeRecord> grades;
}

final _reportDataProvider = FutureProvider.autoDispose<_ReportData>((ref) async {
  final repo = ref.watch(genericDataRepoProvider);
  final res = await Future.wait([
    repo.list('students'),
    repo.list('subjects'),
    repo.list('grades'),
  ]);
  return _ReportData(
    students: res[0],
    subjects: res[1].map(SubjectRecord.fromJson).toList(growable: false),
    grades: res[2].map(GradeRecord.fromJson).toList(growable: false),
  );
});

class ReportCardsPage extends ConsumerStatefulWidget {
  const ReportCardsPage({super.key});

  @override
  ConsumerState<ReportCardsPage> createState() => _ReportCardsPageState();
}

class _ReportCardsPageState extends ConsumerState<ReportCardsPage> {
  String _term = 'T1';
  String? _selectedStudentId;

  Future<void> _printBulletin({
    required Map<String, dynamic> student,
    required List<BulletinLine> lines,
    required double avg,
    required int? rank,
  }) async {
    final fullName = '${student['first_name'] ?? ''} ${student['last_name'] ?? ''}'.trim();
    final pdf = pw.Document();
    pdf.addPage(
      pw.Page(
        pageFormat: PdfPageFormat.a4,
        margin: const pw.EdgeInsets.all(28),
        build: (context) => pw.Column(
          crossAxisAlignment: pw.CrossAxisAlignment.start,
          children: [
            pw.Container(
              padding: const pw.EdgeInsets.all(14),
              decoration: const pw.BoxDecoration(
                color: PdfColor.fromInt(0xFF12355B),
              ),
              child: pw.Row(
                mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
                children: [
                  pw.Text(
                    'EduGabon — Bulletin scolaire',
                    style: pw.TextStyle(
                      color: PdfColors.white,
                      fontSize: 16,
                      fontWeight: pw.FontWeight.bold,
                    ),
                  ),
                  pw.Text(
                    'Periode : $_term',
                    style: const pw.TextStyle(color: PdfColors.amber, fontSize: 12),
                  ),
                ],
              ),
            ),
            pw.SizedBox(height: 16),
            pw.Text('Eleve : $fullName', style: pw.TextStyle(fontSize: 13, fontWeight: pw.FontWeight.bold)),
            pw.Text('Matricule : ${student['matricule'] ?? '-'}', style: const pw.TextStyle(fontSize: 11)),
            if (rank != null) pw.Text('Rang : #$rank', style: const pw.TextStyle(fontSize: 11)),
            pw.SizedBox(height: 14),
            pw.TableHelper.fromTextArray(
              headerStyle: pw.TextStyle(fontWeight: pw.FontWeight.bold, color: PdfColors.white),
              headerDecoration: const pw.BoxDecoration(color: PdfColor.fromInt(0xFF0E8F6E)),
              headers: ['Matiere', 'Eval.', 'Moyenne /20', 'Coef.', 'Points'],
              data: [
                for (final l in lines)
                  [
                    l.subject.name,
                    '${l.count}',
                    l.moyenne.toStringAsFixed(2),
                    l.coefficient.toStringAsFixed(1),
                    l.points.toStringAsFixed(2),
                  ],
              ],
            ),
            pw.SizedBox(height: 16),
            pw.Container(
              padding: const pw.EdgeInsets.all(12),
              decoration: pw.BoxDecoration(
                border: pw.Border.all(color: const PdfColor.fromInt(0xFF12355B)),
              ),
              child: pw.Row(
                mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
                children: [
                  pw.Text(
                    'Moyenne generale : ${avg.toStringAsFixed(2)} / 20',
                    style: pw.TextStyle(fontSize: 13, fontWeight: pw.FontWeight.bold),
                  ),
                  pw.Text(
                    'Mention : ${mentionForAverage(avg)}',
                    style: pw.TextStyle(fontSize: 12, fontWeight: pw.FontWeight.bold),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );

    await Printing.layoutPdf(onLayout: (format) async => pdf.save());
  }

  @override
  Widget build(BuildContext context) {
    final dataAsync = ref.watch(_reportDataProvider);

    return SingleChildScrollView(
      padding: const EdgeInsets.all(20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          EduPageHeader(
            title: 'Bulletins & classement PDF',
            subtitle: 'Calculs pondérés en parité stricte avec grades.ts et export A4.',
            actions: [
              DropdownButton<String>(
                value: _term,
                items: const [
                  DropdownMenuItem(value: 'T1', child: Text('Trimestre 1')),
                  DropdownMenuItem(value: 'T2', child: Text('Trimestre 2')),
                  DropdownMenuItem(value: 'T3', child: Text('Trimestre 3')),
                  DropdownMenuItem(value: 'all', child: Text('Année complète')),
                ],
                onChanged: (v) {
                  if (v != null) setState(() => _term = v);
                },
              ),
              OutlinedButton.icon(
                onPressed: () => ref.invalidate(_reportDataProvider),
                icon: const Icon(Icons.refresh, size: 18),
                label: const Text('Actualiser'),
              ),
            ],
          ),
          dataAsync.when(
            loading: () => const EduLoadingView(),
            error: (e, _) => EduErrorView(
              message: e.toString(),
              onRetry: () => ref.invalidate(_reportDataProvider),
            ),
            data: (data) {
              if (data.students.isEmpty) {
                return const EduEmptyView(
                  title: 'Aucun élève disponible',
                  subtitle: 'Les bulletins s\'affichent dès que des élèves et notes existent.',
                  icon: Icons.picture_as_pdf_outlined,
                );
              }
              final activeId = _selectedStudentId ?? (data.students.first['id'] ?? '').toString();
              final student = data.students.firstWhere(
                (s) => (s['id'] ?? '').toString() == activeId,
                orElse: () => data.students.first,
              );
              final studentId = (student['id'] ?? '').toString();
              final lines = buildBulletinLines(data.grades, data.subjects, studentId, _term);
              final avg = weightedAverage(lines);
              final ranking = rankStudents(
                data.students.map((s) => (s['id'] ?? '').toString()).toList(),
                data.grades,
                data.subjects,
                _term,
              );
              final studentRankMatches = ranking.where((r) => r.studentId == studentId);
              final studentRank = studentRankMatches.isEmpty ? null : studentRankMatches.first.rank;

              return Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  EduSectionCard(
                    title: 'Sélection de l\'élève',
                    icon: Icons.person_outline,
                    trailing: ElevatedButton.icon(
                      onPressed: lines.isEmpty
                          ? null
                          : () => _printBulletin(
                                student: student,
                                lines: lines,
                                avg: avg,
                                rank: studentRank,
                              ),
                      icon: const Icon(Icons.print_outlined, size: 18),
                      label: const Text('Générer / Imprimer PDF'),
                    ),
                    child: DropdownButtonFormField<String>(
                      value: studentId,
                      decoration: const InputDecoration(labelText: 'Élève'),
                      items: [
                        for (final s in data.students)
                          DropdownMenuItem(
                            value: (s['id'] ?? '').toString(),
                            child: Text('${s['first_name'] ?? ''} ${s['last_name'] ?? ''}'.trim()),
                          ),
                      ],
                      onChanged: (v) => setState(() => _selectedStudentId = v),
                    ),
                  ),
                  const SizedBox(height: 16),
                  if (lines.isEmpty)
                    const EduEmptyView(
                      title: 'Aucune note pour cette période',
                      icon: Icons.grade_outlined,
                    )
                  else
                    EduSectionCard(
                      title: 'Moyenne générale : ${avg.toStringAsFixed(2)} / 20',
                      subtitle:
                          'Mention : ${mentionForAverage(avg)}${studentRank != null ? ' · Rang #$studentRank' : ''}',
                      icon: Icons.analytics_outlined,
                      trailing: EduBadge(
                        label: mentionForAverage(avg),
                        background: avg >= 10
                            ? EduGabonColors.emeraldSoft
                            : EduGabonColors.dangerSoft,
                        foreground: avg >= 10
                            ? EduGabonColors.emerald
                            : EduGabonColors.danger,
                      ),
                      child: SingleChildScrollView(
                        scrollDirection: Axis.horizontal,
                        child: DataTable(
                          columns: const [
                            DataColumn(label: Text('Matière')),
                            DataColumn(label: Text('Nb notes'), numeric: true),
                            DataColumn(label: Text('Moyenne /20'), numeric: true),
                            DataColumn(label: Text('Coef.'), numeric: true),
                            DataColumn(label: Text('Points'), numeric: true),
                          ],
                          rows: [
                            for (final l in lines)
                              DataRow(cells: [
                                DataCell(Text(l.subject.name)),
                                DataCell(Text('${l.count}')),
                                DataCell(Text(l.moyenne.toStringAsFixed(2))),
                                DataCell(Text(l.coefficient.toStringAsFixed(1))),
                                DataCell(Text(l.points.toStringAsFixed(2))),
                              ]),
                          ],
                        ),
                      ),
                    ),
                ],
              );
            },
          ),
        ],
      ),
    );
  }
}

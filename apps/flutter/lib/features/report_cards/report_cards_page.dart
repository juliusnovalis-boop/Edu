import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:printing/printing.dart';
import '../../core/design_system/edugabon_colors.dart';
import '../../core/network/providers.dart';
import '../../shared/utils/formatters.dart';
import '../../shared/widgets/status_views.dart';
import 'bulletin_pdf_builder.dart';
import 'grade_calculator.dart';

class _ReportData {
  const _ReportData({
    required this.students,
    required this.subjects,
    required this.grades,
    required this.establishmentName,
    required this.schoolYear,
  });

  final List<Map<String, dynamic>> students;
  final List<SubjectRecord> subjects;
  final List<GradeRecord> grades;
  final String establishmentName;
  final String schoolYear;
}

final _reportDataProvider = FutureProvider.autoDispose<_ReportData>((ref) async {
  final repo = ref.watch(genericDataRepoProvider);
  final client = ref.watch(dioClientProvider);
  final res = await Future.wait([
    repo.list('students'),
    repo.list('subjects'),
    repo.list('grades'),
    repo.list('establishments'),
  ]);

  String schoolYear = 'Année active';
  try {
    final yr = await client.get<List<dynamic>>('/api/academic-years');
    for (final row in (yr.data ?? const [])) {
      if (row is Map && row['status'] == 'ACTIVE') {
        schoolYear = (row['name'] ?? schoolYear).toString();
        break;
      }
    }
  } catch (_) {
    /* fallback libellé neutre */
  }

  final estName = res[3].isNotEmpty
      ? (res[3].first['name'] ?? 'Établissement EduGabon').toString()
      : 'Établissement EduGabon';

  return _ReportData(
    students: res[0],
    subjects: res[1].map(SubjectRecord.fromJson).toList(growable: false),
    grades: res[2].map(GradeRecord.fromJson).toList(growable: false),
    establishmentName: estName,
    schoolYear: schoolYear,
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

  String get _termLabel {
    switch (_term) {
      case 'T1':
        return 'Trimestre 1';
      case 'T2':
        return 'Trimestre 2';
      case 'T3':
        return 'Trimestre 3';
      default:
        return 'Année complète';
    }
  }

  Future<void> _printBulletin({
    required _ReportData data,
    required Map<String, dynamic> student,
    required List<BulletinLine> lines,
    required double avg,
    required int? rank,
  }) async {
    final theme = await loadEduGabonPdfTheme();
    final fullName = '${student['first_name'] ?? ''} ${student['last_name'] ?? ''}'.trim();
    final bytes = await buildBulletinPdfBytes(
      theme: theme,
      studentFullName: fullName,
      matricule: (student['matricule'] ?? '-').toString(),
      establishmentName: data.establishmentName,
      schoolYear: data.schoolYear,
      termLabel: _termLabel,
      lines: lines,
      generalAverage: avg,
      rank: rank,
    );
    await Printing.layoutPdf(onLayout: (format) async => bytes);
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
            subtitle: 'Calculs pondérés en parité stricte avec grades.ts et export A4 Unicode (DejaVu Sans).',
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
                                data: data,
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
                            DataColumn(label: Text('Éval.'), numeric: true),
                            DataColumn(label: Text('Moyenne /20'), numeric: true),
                            DataColumn(label: Text('Coef.'), numeric: true),
                            DataColumn(label: Text('Points'), numeric: true),
                            DataColumn(label: Text('Appréciation')),
                          ],
                          rows: [
                            for (final l in lines)
                              DataRow(cells: [
                                DataCell(Text(l.subject.name)),
                                DataCell(Text('${l.count}')),
                                DataCell(Text(l.moyenne.toStringAsFixed(2))),
                                DataCell(Text(l.coefficient.toStringAsFixed(1))),
                                DataCell(Text(l.points.toStringAsFixed(2))),
                                DataCell(Text(l.appreciation.isEmpty ? '—' : l.appreciation)),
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

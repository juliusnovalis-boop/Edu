/// Calculs pédagogiques EduGabon — PARITÉ EXACTE avec `src/spa/lib/grades.ts`
/// et `src/spa/lib/types.ts` (`average`, `buildBulletinLines`, `weightedAverage`, `rankStudents`).
class GradeRecord {
  const GradeRecord({
    required this.id,
    required this.studentId,
    required this.subjectId,
    required this.value,
    required this.maxValue,
    required this.term,
    this.appreciation,
  });

  final String id;
  final String studentId;
  final String subjectId;
  final double value;
  final double maxValue;
  final String term;
  final String? appreciation;

  factory GradeRecord.fromJson(Map<String, dynamic> json) => GradeRecord(
        id: (json['id'] ?? '').toString(),
        studentId: (json['student_id'] ?? '').toString(),
        subjectId: (json['subject_id'] ?? '').toString(),
        value: _toDouble(json['value']),
        maxValue: _toDouble(json['max_value'], fallback: 20),
        term: (json['term'] ?? 'T1').toString(),
        appreciation: json['appreciation'] as String?,
      );
}

class SubjectRecord {
  const SubjectRecord({
    required this.id,
    required this.name,
    required this.coefficient,
  });

  final String id;
  final String name;
  final double coefficient;

  factory SubjectRecord.fromJson(Map<String, dynamic> json) => SubjectRecord(
        id: (json['id'] ?? '').toString(),
        name: (json['name'] ?? '').toString(),
        coefficient: _toDouble(json['coefficient'], fallback: 1),
      );
}

class BulletinLine {
  const BulletinLine({
    required this.subject,
    required this.count,
    required this.moyenne,
    required this.coefficient,
    required this.points,
    required this.appreciation,
  });

  final SubjectRecord subject;
  final int count;
  final double moyenne;
  final double coefficient;
  final double points;
  final String appreciation;
}

class RankedStudent {
  const RankedStudent({
    required this.studentId,
    required this.moyenne,
    required this.count,
    required this.rank,
  });

  final String studentId;
  final double moyenne;
  final int count;
  final int rank;
}

double _toDouble(Object? raw, {double fallback = 0}) {
  if (raw is num) return raw.toDouble();
  final parsed = double.tryParse((raw ?? '').toString().replaceAll(',', '.'));
  return parsed ?? fallback;
}

/// Équivalent exact de `average()` dans `src/spa/lib/types.ts:632`.
double averageOn20(List<GradeRecord> grades) {
  if (grades.isEmpty) return 0;
  final total = grades.fold<double>(
    0,
    (sum, g) => sum + (g.value / (g.maxValue == 0 ? 20 : g.maxValue)) * 20,
  );
  return total / grades.length;
}

List<GradeRecord> filterByTerm(List<GradeRecord> rows, String term) {
  if (term == 'all') return rows;
  return rows.where((r) => r.term == term).toList(growable: false);
}

/// Équivalent exact de `buildBulletinLines()` dans `src/spa/lib/grades.ts:18`.
List<BulletinLine> buildBulletinLines(
  List<GradeRecord> grades,
  List<SubjectRecord> subjects,
  String studentId,
  String term,
) {
  final own = filterByTerm(grades, term)
      .where((g) => g.studentId == studentId)
      .toList(growable: false);

  final lines = <BulletinLine>[];
  for (final subject in subjects) {
    final subjectGrades = own.where((g) => g.subjectId == subject.id).toList();
    if (subjectGrades.isEmpty) continue;
    final moy = averageOn20(subjectGrades);
    final coef = subject.coefficient == 0 ? 1.0 : subject.coefficient;
    final firstApp = subjectGrades
        .map((g) => (g.appreciation ?? '').trim())
        .firstWhere((a) => a.isNotEmpty, orElse: () => '');
    lines.add(BulletinLine(
      subject: subject,
      count: subjectGrades.length,
      moyenne: moy,
      coefficient: coef,
      points: moy * coef,
      appreciation: firstApp,
    ));
  }
  return lines;
}

/// Équivalent exact de `weightedAverage()` dans `src/spa/lib/grades.ts:43`.
double weightedAverage(List<BulletinLine> lines) {
  final totalCoef = lines.fold<double>(0, (sum, l) => sum + l.coefficient);
  if (totalCoef == 0) return 0;
  final totalPts = lines.fold<double>(0, (sum, l) => sum + l.points);
  return totalPts / totalCoef;
}

/// Équivalent exact de `rankStudents()` dans `src/spa/lib/grades.ts:57`.
List<RankedStudent> rankStudents(
  List<String> studentIds,
  List<GradeRecord> grades,
  List<SubjectRecord> subjects,
  String term,
) {
  final termGrades = filterByTerm(grades, term);
  final scored = <({String id, double moyenne, int count})>[];
  for (final id in studentIds) {
    final count = termGrades.where((g) => g.studentId == id).length;
    if (count == 0) continue;
    final lines = buildBulletinLines(termGrades, subjects, id, 'all');
    scored.add((id: id, moyenne: weightedAverage(lines), count: count));
  }
  scored.sort((a, b) => b.moyenne.compareTo(a.moyenne));
  return [
    for (var i = 0; i < scored.length; i++)
      RankedStudent(
        studentId: scored[i].id,
        moyenne: scored[i].moyenne,
        count: scored[i].count,
        rank: i + 1,
      ),
  ];
}

import 'package:edugabon_flutter/features/report_cards/grade_calculator.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  const subjects = [
    SubjectRecord(id: 'math', name: 'Mathématiques', coefficient: 4),
    SubjectRecord(id: 'fr', name: 'Français', coefficient: 2),
  ];

  const grades = [
    GradeRecord(id: 'g1', studentId: 's1', subjectId: 'math', value: 15, maxValue: 20, term: 'T1'),
    GradeRecord(id: 'g2', studentId: 's1', subjectId: 'math', value: 8, maxValue: 10, term: 'T1'), // 16/20 -> avg math 15.5
    GradeRecord(id: 'g3', studentId: 's1', subjectId: 'fr', value: 12, maxValue: 20, term: 'T1'), // avg fr 12
    GradeRecord(id: 'g4', studentId: 's2', subjectId: 'math', value: 10, maxValue: 20, term: 'T1'),
    GradeRecord(id: 'g5', studentId: 's1', subjectId: 'math', value: 18, maxValue: 20, term: 'T2'),
  ];

  test('averageOn20 normalise les barèmes comme types.ts', () {
    expect(averageOn20([grades[0], grades[1]]), closeTo(15.5, 1e-6));
    expect(averageOn20(const []), 0);
  });

  test('buildBulletinLines + weightedAverage correspondent à grades.ts', () {
    final lines = buildBulletinLines(grades, subjects, 's1', 'T1');
    expect(lines.length, 2);
    // (15.5 * 4 + 12 * 2) / (4 + 2) = 86 / 6 = 14.333333
    expect(weightedAverage(lines), closeTo(86 / 6, 1e-6));
  });

  test('rankStudents classe par moyenne pondérée décroissante', () {
    final ranked = rankStudents(['s2', 's1', 's3'], grades, subjects, 'T1');
    expect(ranked.length, 2);
    expect(ranked[0].studentId, 's1');
    expect(ranked[0].rank, 1);
    expect(ranked[1].studentId, 's2');
    expect(ranked[1].rank, 2);
  });
}

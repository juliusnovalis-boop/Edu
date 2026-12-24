import 'package:edugabon_flutter/core/auth/session_model.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('EduRole hiérarchie conforme à rbac.ts', () {
    expect(EduRole.superAdmin.rank, 100);
    expect(EduRole.admin.rank, 60);
    expect(EduRole.teacher.rank, 30);
    expect(EduRole.parent.rank, 15);
    expect(EduRole.student.rank, 10);
    expect(EduRole.fromString('admin'), EduRole.admin);
    expect(EduRole.fromString('unknown'), EduRole.student);
  });

  test('SessionUser.fromJson désérialise les permissions', () {
    final u = SessionUser.fromJson({
      'userId': 'u1',
      'loginId': 'EDU-GSSE-ADM',
      'name': 'Direction',
      'role': 'ADMIN',
      'status': 'DEMO',
      'schoolId': 'est-demo-lbv',
      'permissions': ['classes.read', 'classes.create'],
      'environment': 'demo',
    });
    expect(u.isAdminOrAbove, isTrue);
    expect(u.isSuperAdmin, isFalse);
    expect(u.can('classes.create'), isTrue);
    expect(u.can('ai.configure'), isFalse);
  });
}

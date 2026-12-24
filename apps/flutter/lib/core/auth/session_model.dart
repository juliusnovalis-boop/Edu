/// Rôles officiels EduGabon alignés sur `src/lib/server/rbac.ts`.
enum EduRole {
  superAdmin('SUPER_ADMIN', 100),
  admin('ADMIN', 60),
  teacher('TEACHER', 30),
  parent('PARENT', 15),
  student('STUDENT', 10);

  const EduRole(this.wireValue, this.rank);

  final String wireValue;
  final int rank;

  static EduRole fromString(String? raw) {
    final normalized = (raw ?? '').trim().toUpperCase();
    for (final r in EduRole.values) {
      if (r.wireValue == normalized) return r;
    }
    return EduRole.student;
  }

  String get displayLabel {
    switch (this) {
      case EduRole.superAdmin:
        return 'Super Admin';
      case EduRole.admin:
        return 'Administration';
      case EduRole.teacher:
        return 'Enseignant';
      case EduRole.parent:
        return 'Parent';
      case EduRole.student:
        return 'Élève';
    }
  }
}

/// Session utilisateur retournée par `/api/auth/login` et `/api/auth/me`.
class SessionUser {
  const SessionUser({
    required this.userId,
    required this.loginId,
    required this.name,
    required this.role,
    required this.status,
    required this.permissions,
    required this.environment,
    this.email,
    this.schoolId,
    this.isSuperAdmin = false,
    this.mustChangePassword = false,
  });

  final String userId;
  final String loginId;
  final String name;
  final String? email;
  final EduRole role;
  final String status;
  final String? schoolId;
  final bool isSuperAdmin;
  final bool mustChangePassword;
  final List<String> permissions;
  final String environment;

  bool can(String permission) {
    if (isSuperAdmin || role == EduRole.superAdmin) return true;
    return permissions.contains(permission);
  }

  bool get isAdminOrAbove => role.rank >= EduRole.admin.rank;
  bool get isTeacherOrAbove => role.rank >= EduRole.teacher.rank;
  bool get isParent => role == EduRole.parent;
  bool get isStudent => role == EduRole.student;

  factory SessionUser.fromJson(Map<String, dynamic> json) {
    final permsRaw = json['permissions'];
    final perms = permsRaw is List
        ? permsRaw.map((e) => e.toString()).toList(growable: false)
        : const <String>[];
    final role = EduRole.fromString(json['role'] as String?);
    return SessionUser(
      userId: (json['userId'] ?? '').toString(),
      loginId: (json['loginId'] ?? '').toString(),
      name: (json['name'] ?? json['loginId'] ?? '').toString(),
      email: json['email'] as String?,
      role: role,
      status: (json['status'] ?? '').toString(),
      schoolId: json['schoolId'] as String?,
      isSuperAdmin: json['isSuperAdmin'] == true || role == EduRole.superAdmin,
      mustChangePassword: json['mustChangePassword'] == true,
      permissions: perms,
      environment: (json['environment'] ?? 'demo').toString(),
    );
  }
}

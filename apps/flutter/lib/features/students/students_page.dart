import 'dart:convert';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../config/app_config.dart';
import '../../core/design_system/edugabon_colors.dart';
import '../../core/network/providers.dart';
import '../../shared/widgets/generic_crud_page.dart';

class StudentsPage extends ConsumerWidget {
  const StudentsPage({super.key});

  Future<void> _importCsv(BuildContext context, WidgetRef ref) async {
    final picked = await FilePicker.platform.pickFiles(
      type: FileType.custom,
      allowedExtensions: AppConfig.allowedImportExtensions,
      withData: true,
    );
    if (picked == null || picked.files.isEmpty) return;

    final file = picked.files.single;
    final ext = (file.extension ?? '').toLowerCase();
    // Validation stricte par liste blanche avant lecture (règle LOT5/LOT6A).
    if (!AppConfig.allowedImportExtensions.contains(ext)) {
      if (!context.mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          backgroundColor: EduGabonColors.danger,
          content: Text(
            'Extension .$ext refusée. Formats autorisés : ${AppConfig.allowedImportExtensions.join(", ")}.',
          ),
        ),
      );
      return;
    }

    final bytes = file.bytes;
    if (bytes == null) return;
    final text = utf8.decode(bytes, allowMalformed: true);
    final lines = text
        .split(RegExp(r'\r?\n'))
        .map((l) => l.trim())
        .where((l) => l.isNotEmpty)
        .toList();
    if (lines.length < 2) {
      if (!context.mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Fichier vide ou sans ligne de données.')),
      );
      return;
    }

    final sep = ext == 'tsv' ? '\t' : (lines.first.contains(';') ? ';' : ',');
    final headers = lines.first.split(sep).map((h) => h.trim().toLowerCase()).toList();
    final rows = <Map<String, dynamic>>[];
    for (final line in lines.skip(1)) {
      final cols = line.split(sep);
      final map = <String, dynamic>{};
      for (var i = 0; i < headers.length && i < cols.length; i++) {
        map[headers[i]] = cols[i].trim();
      }
      rows.add(map);
    }

    try {
      await ref.read(dioClientProvider).post<dynamic>(
            '/api/students/bulk',
            data: {'rows': rows},
          );
      if (!context.mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Import envoyé (${rows.length} ligne(s)).')),
      );
    } catch (e) {
      if (!context.mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          backgroundColor: EduGabonColors.danger,
          content: Text('Échec de l\'import : $e'),
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(authControllerProvider).user;
    final canWrite = user?.can('users.create') ?? false;

    return GenericCrudPage(
      title: 'Élèves',
      subtitle: 'Annuaire scolaire et import CSV/TSV à liste blanche stricte.',
      table: 'students',
      icon: Icons.school_outlined,
      canWrite: canWrite,
      extraActions: [
        if (canWrite)
          OutlinedButton.icon(
            onPressed: () => _importCsv(context, ref),
            icon: const Icon(Icons.upload_file_outlined, size: 18),
            label: const Text('Importer CSV/TSV'),
          ),
      ],
      fields: const [
        CrudFieldSpec(key: 'first_name', label: 'Prénom', required: true),
        CrudFieldSpec(key: 'last_name', label: 'Nom', required: true),
        CrudFieldSpec(key: 'gender', label: 'Genre', options: ['M', 'F']),
        CrudFieldSpec(key: 'matricule', label: 'Matricule'),
        CrudFieldSpec(key: 'class_id', label: 'ID Classe'),
        CrudFieldSpec(key: 'parent_name', label: 'Nom du parent'),
        CrudFieldSpec(key: 'parent_phone', label: 'Téléphone parent'),
      ],
      customLoader: (ref) async {
        final res = await ref.read(dioClientProvider).get<dynamic>('/api/students/directory');
        final data = res.data;
        if (data is List) {
          return data.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
        }
        if (data is Map && data['students'] is List) {
          return (data['students'] as List)
              .whereType<Map>()
              .map((e) => Map<String, dynamic>.from(e))
              .toList();
        }
        return ref.read(genericDataRepoProvider).list('students');
      },
      customCreate: (ref, payload) async {
        await ref.read(dioClientProvider).post<dynamic>('/api/students/directory', data: payload);
      },
      customUpdate: (ref, id, payload) async {
        await ref.read(dioClientProvider).put<dynamic>(
              '/api/students/directory',
              data: {'id': id, ...payload},
            );
      },
      customDelete: (ref, id) async {
        await ref.read(dioClientProvider).delete<dynamic>(
              '/api/students/directory',
              queryParameters: {'id': id},
            );
      },
      titleBuilder: (r) => '${r['first_name'] ?? ''} ${r['last_name'] ?? ''}'.trim(),
      subtitleBuilder: (r) => [
        if (r['matricule'] != null) 'Mat. ${r['matricule']}',
        if (r['class_id'] != null) 'Classe: ${r['class_id']}',
        if (r['parent_phone'] != null) 'Tél: ${r['parent_phone']}',
      ].join(' · '),
      badgeBuilder: (r) => (r['status'] ?? 'actif').toString(),
    );
  }
}

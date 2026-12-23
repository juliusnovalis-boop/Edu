import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/design_system/edugabon_colors.dart';
import '../../core/network/providers.dart';
import 'status_views.dart';

class CrudFieldSpec {
  const CrudFieldSpec({
    required this.key,
    required this.label,
    this.required = false,
    this.initialValue = '',
    this.hint,
    this.isNumber = false,
    this.options,
    this.optionLabels,
  });

  final String key;
  final String label;
  final bool required;
  final String initialValue;
  final String? hint;
  final bool isNumber;
  final List<String>? options;
  final Map<String, String>? optionLabels;
}

/// Écran CRUD générique connecté réellement au backend EduGabon (`/api/data/[table]`).
/// Ne masque aucune erreur, n'affiche aucun faux succès.
class GenericCrudPage extends ConsumerStatefulWidget {
  const GenericCrudPage({
    required this.title,
    required this.subtitle,
    required this.table,
    required this.fields,
    required this.titleBuilder,
    required this.subtitleBuilder,
    required this.canWrite,
    this.icon = Icons.list_alt_outlined,
    this.canDelete = true,
    this.extraActions = const [],
    this.searchExtractor,
    this.customLoader,
    this.customCreate,
    this.customUpdate,
    this.customDelete,
    this.badgeBuilder,
    super.key,
  });

  final String title;
  final String subtitle;
  final String table;
  final IconData icon;
  final List<CrudFieldSpec> fields;
  final String Function(Map<String, dynamic> row) titleBuilder;
  final String Function(Map<String, dynamic> row) subtitleBuilder;
  final String? Function(Map<String, dynamic> row)? badgeBuilder;
  final String Function(Map<String, dynamic> row)? searchExtractor;
  final bool canWrite;
  final bool canDelete;
  final List<Widget> extraActions;

  final Future<List<Map<String, dynamic>>> Function(WidgetRef ref)? customLoader;
  final Future<void> Function(WidgetRef ref, Map<String, dynamic> payload)? customCreate;
  final Future<void> Function(WidgetRef ref, String id, Map<String, dynamic> payload)? customUpdate;
  final Future<void> Function(WidgetRef ref, String id)? customDelete;

  @override
  ConsumerState<GenericCrudPage> createState() => _GenericCrudPageState();
}

class _GenericCrudPageState extends ConsumerState<GenericCrudPage> {
  List<Map<String, dynamic>> _rows = const [];
  bool _loading = true;
  String? _error;
  String _search = '';

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final rows = widget.customLoader != null
          ? await widget.customLoader!(ref)
          : await ref.read(genericDataRepoProvider).list(widget.table);
      if (!mounted) return;
      setState(() {
        _rows = rows;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.toString();
        _loading = false;
      });
    }
  }

  Future<void> _openEditor([Map<String, dynamic>? existing]) async {
    final payload = await showDialog<Map<String, dynamic>>(
      context: context,
      builder: (ctx) => _GenericCrudEditorDialog(
        title: existing == null ? 'Ajouter — ${widget.title}' : 'Modifier — ${widget.title}',
        confirmLabel: existing == null ? 'Créer' : 'Enregistrer',
        fields: widget.fields,
        existing: existing,
      ),
    );

    if (payload == null || !mounted) return;

    try {
      final repo = ref.read(genericDataRepoProvider);
      if (existing == null) {
        if (widget.customCreate != null) {
          await widget.customCreate!(ref, payload);
        } else {
          await repo.create(widget.table, payload);
        }
      } else {
        final id = (existing['id'] ?? '').toString();
        if (widget.customUpdate != null) {
          await widget.customUpdate!(ref, id, payload);
        } else {
          await repo.update(widget.table, id, payload);
        }
      }
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(existing == null ? 'Enregistrement créé.' : 'Enregistrement mis à jour.')),
      );
      await _load();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          backgroundColor: EduGabonColors.danger,
          content: Text('Échec de l\'enregistrement : $e'),
        ),
      );
    }
  }

  Future<void> _confirmDelete(Map<String, dynamic> row) async {
    final id = (row['id'] ?? '').toString();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Confirmer la suppression'),
        content: Text('Supprimer définitivement « ${widget.titleBuilder(row)} » ?'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Annuler')),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: EduGabonColors.danger),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Supprimer'),
          ),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    try {
      if (widget.customDelete != null) {
        await widget.customDelete!(ref, id);
      } else {
        await ref.read(genericDataRepoProvider).delete(widget.table, id);
      }
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Élément supprimé.')),
      );
      await _load();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          backgroundColor: EduGabonColors.danger,
          content: Text('Échec de la suppression : $e'),
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final filtered = _search.trim().isEmpty
        ? _rows
        : _rows.where((row) {
            final hay = (widget.searchExtractor != null
                    ? widget.searchExtractor!(row)
                    : '${widget.titleBuilder(row)} ${widget.subtitleBuilder(row)}')
                .toLowerCase();
            return hay.contains(_search.trim().toLowerCase());
          }).toList(growable: false);

    return SingleChildScrollView(
      padding: const EdgeInsets.all(20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          EduPageHeader(
            title: widget.title,
            subtitle: widget.subtitle,
            actions: [
              ...widget.extraActions,
              OutlinedButton.icon(
                onPressed: _load,
                icon: const Icon(Icons.refresh, size: 18),
                label: const Text('Actualiser'),
              ),
              if (widget.canWrite)
                ElevatedButton.icon(
                  onPressed: () => _openEditor(),
                  icon: const Icon(Icons.add, size: 18),
                  label: const Text('Ajouter'),
                ),
            ],
          ),
          TextField(
            onChanged: (v) => setState(() => _search = v),
            decoration: const InputDecoration(
              prefixIcon: Icon(Icons.search),
              hintText: 'Rechercher...',
            ),
          ),
          const SizedBox(height: 16),
          if (_loading)
            const EduLoadingView()
          else if (_error != null)
            EduErrorView(message: _error!, onRetry: _load)
          else if (filtered.isEmpty)
            EduEmptyView(
              title: 'Aucune donnée trouvée',
              subtitle: _rows.isEmpty
                  ? 'Aucun enregistrement n\'est disponible pour votre périmètre.'
                  : 'Aucun résultat ne correspond à « $_search ».',
              icon: widget.icon,
            )
          else
            Card(
              child: ListView.separated(
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                itemCount: filtered.length,
                separatorBuilder: (_, __) => const Divider(height: 1),
                itemBuilder: (context, idx) {
                  final row = filtered[idx];
                  final rowTitle = widget.titleBuilder(row).trim();
                  final editLabel = rowTitle.isEmpty ? 'Modifier' : 'Modifier $rowTitle';
                  final deleteLabel = rowTitle.isEmpty ? 'Supprimer' : 'Supprimer $rowTitle';
                  final badge = widget.badgeBuilder?.call(row);
                  return ListTile(
                    leading: CircleAvatar(
                      backgroundColor: EduGabonColors.inkSoft,
                      child: Icon(widget.icon, color: EduGabonColors.ink, size: 20),
                    ),
                    title: Text(
                      widget.titleBuilder(row),
                      style: const TextStyle(fontWeight: FontWeight.w700, color: EduGabonColors.ink),
                    ),
                    subtitle: Text(widget.subtitleBuilder(row)),
                    trailing: Semantics(
                      container: true,
                      explicitChildNodes: true,
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          if (badge != null && badge.isNotEmpty) ...[
                            EduBadge(label: badge),
                            const SizedBox(width: 8),
                          ],
                          if (widget.canWrite)
                            Semantics(
                              container: true,
                              button: true,
                              label: editLabel,
                              excludeSemantics: true,
                              onTap: () => _openEditor(row),
                              child: IconButton(
                                tooltip: 'Modifier',
                                icon: const Icon(Icons.edit_outlined, size: 20),
                                onPressed: () => _openEditor(row),
                              ),
                            ),
                          if (widget.canWrite && widget.canDelete)
                            Semantics(
                              container: true,
                              button: true,
                              label: deleteLabel,
                              excludeSemantics: true,
                              onTap: () => _confirmDelete(row),
                              child: IconButton(
                                tooltip: 'Supprimer',
                                icon: const Icon(Icons.delete_outline, color: EduGabonColors.danger, size: 20),
                                onPressed: () => _confirmDelete(row),
                              ),
                            ),
                        ],
                      ),
                    ),
                  );
                },
              ),
            ),
        ],
      ),
    );
  }
}

class _GenericCrudEditorDialog extends StatefulWidget {
  const _GenericCrudEditorDialog({
    required this.title,
    required this.confirmLabel,
    required this.fields,
    this.existing,
  });

  final String title;
  final String confirmLabel;
  final List<CrudFieldSpec> fields;
  final Map<String, dynamic>? existing;

  @override
  State<_GenericCrudEditorDialog> createState() => _GenericCrudEditorDialogState();
}

class _GenericCrudEditorDialogState extends State<_GenericCrudEditorDialog> {
  final _formKey = GlobalKey<FormState>();
  final Map<String, TextEditingController> _controllers = <String, TextEditingController>{};
  final Map<String, String> _selectedOptions = <String, String>{};

  @override
  void initState() {
    super.initState();
    for (final f in widget.fields) {
      final raw = widget.existing != null
          ? (widget.existing![f.key] ?? '').toString()
          : f.initialValue;
      if (f.options != null && f.options!.isNotEmpty) {
        _selectedOptions[f.key] = f.options!.contains(raw) ? raw : f.options!.first;
      } else {
        _controllers[f.key] = TextEditingController(text: raw);
      }
    }
  }

  @override
  void dispose() {
    for (final c in _controllers.values) {
      c.dispose();
    }
    super.dispose();
  }

  void _submit() {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    final payload = <String, dynamic>{};
    for (final f in widget.fields) {
      if (f.options != null && f.options!.isNotEmpty) {
        payload[f.key] = _selectedOptions[f.key];
      } else {
        final txt = _controllers[f.key]!.text.trim();
        if (f.isNumber && txt.isNotEmpty) {
          payload[f.key] = double.parse(txt.replaceAll(',', '.'));
        } else {
          payload[f.key] = txt.isEmpty ? null : txt;
        }
      }
    }
    Navigator.pop(context, payload);
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: Text(widget.title),
      content: SizedBox(
        width: 460,
        child: SingleChildScrollView(
          child: Form(
            key: _formKey,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                for (final f in widget.fields) ...[
                  if (f.options != null && f.options!.isNotEmpty)
                    DropdownButtonFormField<String>(
                      value: _selectedOptions[f.key],
                      decoration: InputDecoration(labelText: f.label),
                      items: [
                        for (final opt in f.options!)
                          DropdownMenuItem(
                            value: opt,
                            child: Text(f.optionLabels?[opt] ?? opt),
                          ),
                      ],
                      onChanged: (v) {
                        if (v != null) {
                          setState(() => _selectedOptions[f.key] = v);
                        }
                      },
                    )
                  else
                    TextFormField(
                      controller: _controllers[f.key],
                      keyboardType: f.isNumber
                          ? const TextInputType.numberWithOptions(decimal: true)
                          : TextInputType.text,
                      decoration: InputDecoration(
                        labelText: f.label,
                        hintText: f.hint,
                      ),
                      validator: (v) {
                        if (f.required && (v == null || v.trim().isEmpty)) {
                          return 'Champ requis';
                        }
                        if (f.isNumber && v != null && v.trim().isNotEmpty) {
                          if (double.tryParse(v.trim().replaceAll(',', '.')) == null) {
                            return 'Nombre invalide';
                          }
                        }
                        return null;
                      },
                    ),
                  const SizedBox(height: 12),
                ],
              ],
            ),
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('Annuler'),
        ),
        ElevatedButton(
          onPressed: _submit,
          child: Text(widget.confirmLabel),
        ),
      ],
    );
  }
}

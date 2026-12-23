import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/design_system/edugabon_colors.dart';
import '../../core/network/providers.dart';
import '../../shared/widgets/status_views.dart';

/// Pointage QR EduGabon — Saisie manuelle et douchette USB/Bluetooth (HID clavier) uniquement.
/// La caméra QR reste STRICTEMENT DÉSACTIVÉE (aucun plugin caméra).
class QrAttendancePage extends ConsumerStatefulWidget {
  const QrAttendancePage({super.key});

  @override
  ConsumerState<QrAttendancePage> createState() => _QrAttendancePageState();
}

class _QrAttendancePageState extends ConsumerState<QrAttendancePage> {
  final _tokenCtrl = TextEditingController();
  final _focusNode = FocusNode();
  List<Map<String, dynamic>> _sessions = const [];
  String? _selectedSessionId;
  bool _loading = true;
  bool _submitting = false;
  String? _error;
  DateTime? _lastSubmitAt;
  String? _lastScannedToken;
  String? _feedback;
  bool _feedbackOk = true;

  @override
  void initState() {
    super.initState();
    _loadSessions();
  }

  @override
  void dispose() {
    _tokenCtrl.dispose();
    _focusNode.dispose();
    super.dispose();
  }

  Future<void> _loadSessions() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await ref.read(dioClientProvider).get<dynamic>('/api/qr/attendance/sessions');
      final data = res.data;
      final list = data is List
          ? data.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList()
          : (data is Map && data['sessions'] is List)
              ? (data['sessions'] as List).whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList()
              : <Map<String, dynamic>>[];
      if (!mounted) return;
      setState(() {
        _sessions = list;
        _selectedSessionId ??= list.isNotEmpty ? (list.first['id'] ?? '').toString() : null;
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

  Future<void> _submitScan() async {
    final token = _tokenCtrl.text.trim();
    if (token.isEmpty || _selectedSessionId == null || _selectedSessionId!.isEmpty) return;

    // Anti-rebond court adapté aux douchettes HID (CR+LF / double lecture immédiate).
    final now = DateTime.now();
    if (_submitting) return;
    if (_lastScannedToken == token &&
        _lastSubmitAt != null &&
        now.difference(_lastSubmitAt!).inMilliseconds < 500) {
      return;
    }

    _lastScannedToken = token;
    _lastSubmitAt = now;
    setState(() {
      _submitting = true;
      _feedback = null;
    });

    try {
      await ref.read(dioClientProvider).post<dynamic>(
            '/api/qr/attendance/scan',
            data: {
              'session_id': _selectedSessionId,
              'student_token': token,
            },
          );
      if (!mounted) return;
      _tokenCtrl.clear();
      setState(() {
        _feedbackOk = true;
        _feedback = 'Pointage enregistré pour le code « $token ».';
        _submitting = false;
      });
      _focusNode.requestFocus();
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _feedbackOk = false;
        _feedback = 'Échec du pointage : $e';
        _submitting = false;
      });
      _focusNode.requestFocus();
    }
  }

  @override
  Widget build(BuildContext context) {
    return SingleChildScrollView(
      padding: const EdgeInsets.all(20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          EduPageHeader(
            title: 'Pointage QR (HID / Manuel)',
            subtitle: 'Douchette USB/Bluetooth (mode clavier) ou saisie manuelle.',
            actions: [
              OutlinedButton.icon(
                onPressed: _loadSessions,
                icon: const Icon(Icons.refresh, size: 18),
                label: const Text('Actualiser'),
              ),
            ],
          ),
          Container(
            margin: const EdgeInsets.only(bottom: 16),
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: EduGabonColors.inkSoft,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: EduGabonColors.border),
            ),
            child: const Row(
              children: [
                Icon(Icons.videocam_off_outlined, color: EduGabonColors.ink),
                SizedBox(width: 10),
                Expanded(
                  child: Text(
                    'Caméra QR désactivée conformément à la politique EduGabon. Utilisez exclusivement une douchette HID USB/Bluetooth ou la saisie manuelle ci-dessous.',
                    style: TextStyle(fontSize: 12.5, color: EduGabonColors.ink),
                  ),
                ),
              ],
            ),
          ),
          if (_loading)
            const EduLoadingView()
          else if (_error != null)
            EduErrorView(message: _error!, onRetry: _loadSessions)
          else if (_sessions.isEmpty)
            const EduEmptyView(
              title: 'Aucune séance QR ouverte',
              subtitle: 'Créez une séance de présence depuis le backend/admin pour pointer.',
              icon: Icons.qr_code_2_outlined,
            )
          else
            EduSectionCard(
              title: 'Enregistrer une présence',
              icon: Icons.qr_code_scanner_outlined,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  DropdownButtonFormField<String>(
                    value: _selectedSessionId,
                    decoration: const InputDecoration(labelText: 'Séance active'),
                    items: [
                      for (final s in _sessions)
                        DropdownMenuItem(
                          value: (s['id'] ?? '').toString(),
                          child: Text('${s['class_name'] ?? s['class_id'] ?? 'Séance'} · ${s['date'] ?? ''} (${s['status'] ?? ''})'),
                        ),
                    ],
                    onChanged: (v) => setState(() => _selectedSessionId = v),
                  ),
                  const SizedBox(height: 14),
                  TextField(
                    controller: _tokenCtrl,
                    focusNode: _focusNode,
                    autofocus: true,
                    onSubmitted: (_) => _submitScan(),
                    decoration: const InputDecoration(
                      labelText: 'Code QR élève (douchette HID ou saisie manuelle)',
                      prefixIcon: Icon(Icons.keyboard_outlined),
                      hintText: 'Scannez puis Entrée...',
                    ),
                  ),
                  const SizedBox(height: 14),
                  ElevatedButton.icon(
                    onPressed: _submitting ? null : _submitScan,
                    icon: const Icon(Icons.check_circle_outline, size: 18),
                    label: Text(_submitting ? 'Enregistrement...' : 'Valider le pointage'),
                  ),
                  if (_feedback != null) ...[
                    const SizedBox(height: 14),
                    Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: _feedbackOk ? EduGabonColors.emeraldSoft : EduGabonColors.dangerSoft,
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Text(
                        _feedback!,
                        style: TextStyle(
                          fontWeight: FontWeight.w600,
                          color: _feedbackOk ? EduGabonColors.emerald : EduGabonColors.danger,
                        ),
                      ),
                    ),
                  ],
                ],
              ),
            ),
        ],
      ),
    );
  }
}

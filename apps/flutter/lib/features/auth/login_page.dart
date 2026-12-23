import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/design_system/edugabon_brand.dart';
import '../../core/design_system/edugabon_colors.dart';
import '../../core/design_system/paper_scaffold.dart';
import '../../core/network/providers.dart';
import '../../shared/widgets/status_views.dart';

class LoginPage extends ConsumerStatefulWidget {
  const LoginPage({super.key});

  @override
  ConsumerState<LoginPage> createState() => _LoginPageState();
}

class _LoginPageState extends ConsumerState<LoginPage> {
  final _formKey = GlobalKey<FormState>();
  final _idCtrl = TextEditingController();
  final _pwCtrl = TextEditingController();
  bool _obscure = true;

  @override
  void dispose() {
    _idCtrl.dispose();
    _pwCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    await ref.read(authControllerProvider.notifier).login(
          identifier: _idCtrl.text,
          password: _pwCtrl.text,
        );
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authControllerProvider);

    return Scaffold(
      body: PaperBackground(
        child: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(24),
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 440),
                child: Card(
                  child: Padding(
                    padding: const EdgeInsets.all(28),
                    child: Form(
                      key: _formKey,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const Center(child: EduGabonBrand()),
                          const SizedBox(height: 18),
                          const Text(
                            'Connexion à votre espace',
                            textAlign: TextAlign.center,
                            style: TextStyle(
                              color: EduGabonColors.ink,
                              fontSize: 20,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                          const SizedBox(height: 4),
                          const Text(
                            'Authentification sécurisée vérifiée côté serveur.',
                            textAlign: TextAlign.center,
                            style: TextStyle(
                              color: EduGabonColors.mutedForeground,
                              fontSize: 13,
                            ),
                          ),
                          const SizedBox(height: 20),
                          if (auth.errorMessage != null) ...[
                            Container(
                              padding: const EdgeInsets.all(12),
                              decoration: BoxDecoration(
                                color: EduGabonColors.dangerSoft,
                                borderRadius: BorderRadius.circular(10),
                                border: Border.all(
                                  color: EduGabonColors.danger.withValues(alpha: 0.35),
                                ),
                              ),
                              child: Row(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  const Icon(
                                    Icons.error_outline,
                                    color: EduGabonColors.danger,
                                    size: 18,
                                  ),
                                  const SizedBox(width: 8),
                                  Expanded(
                                    child: Text(
                                      auth.retryAfterSeconds != null
                                          ? '${auth.errorMessage} (Nouvelle tentative possible dans ${auth.retryAfterSeconds}s)'
                                          : auth.errorMessage!,
                                      style: const TextStyle(
                                        color: EduGabonColors.danger,
                                        fontSize: 12.5,
                                        fontWeight: FontWeight.w600,
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            const SizedBox(height: 14),
                          ],
                          TextFormField(
                            controller: _idCtrl,
                            textInputAction: TextInputAction.next,
                            decoration: const InputDecoration(
                              labelText: 'Identifiant ou e-mail',
                              prefixIcon: Icon(Icons.person_outline),
                              hintText: 'Ex. EDU-...',
                            ),
                            validator: (v) => (v == null || v.trim().isEmpty)
                                ? 'Identifiant requis'
                                : null,
                          ),
                          const SizedBox(height: 14),
                          TextFormField(
                            controller: _pwCtrl,
                            obscureText: _obscure,
                            onFieldSubmitted: (_) => _submit(),
                            decoration: InputDecoration(
                              labelText: 'Mot de passe',
                              prefixIcon: const Icon(Icons.lock_outline),
                              suffixIcon: IconButton(
                                tooltip: _obscure ? 'Afficher' : 'Masquer',
                                icon: Icon(
                                  _obscure
                                      ? Icons.visibility_outlined
                                      : Icons.visibility_off_outlined,
                                ),
                                onPressed: () =>
                                    setState(() => _obscure = !_obscure),
                              ),
                            ),
                            validator: (v) => (v == null || v.isEmpty)
                                ? 'Mot de passe requis'
                                : null,
                          ),
                          const SizedBox(height: 20),
                          ElevatedButton(
                            onPressed: auth.isSubmitting ? null : _submit,
                            child: auth.isSubmitting
                                ? const SizedBox(
                                    width: 18,
                                    height: 18,
                                    child: CircularProgressIndicator(
                                      strokeWidth: 2,
                                      color: EduGabonColors.ivory,
                                    ),
                                  )
                                : const Text('Se connecter'),
                          ),
                          const SizedBox(height: 16),
                          const Center(
                            child: EduBadge(
                              label: 'Plateforme multi-établissements • HTTPS',
                              background: EduGabonColors.emeraldSoft,
                              foreground: EduGabonColors.emerald,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

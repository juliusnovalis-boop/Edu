import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/network/providers.dart';
import '../../shared/utils/formatters.dart';
import '../../shared/widgets/generic_crud_page.dart';

class PaymentsPage extends ConsumerWidget {
  const PaymentsPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(authControllerProvider).user;
    return GenericCrudPage(
      title: 'Paiements & scolarité',
      subtitle: 'Historique et enregistrement des encaissements (FCFA).',
      table: 'payments',
      icon: Icons.payments_outlined,
      canWrite: user?.can('payments.manage') ?? false,
      fields: const [
        CrudFieldSpec(key: 'student_id', label: 'ID élève', required: true),
        CrudFieldSpec(key: 'amount', label: 'Montant (FCFA)', isNumber: true, required: true),
        CrudFieldSpec(key: 'type', label: 'Type', options: ['scolarite', 'inscription', 'cantine', 'transport', 'autre']),
        CrudFieldSpec(key: 'method', label: 'Mode', options: ['especes', 'mobile_money', 'virement', 'cheque']),
        CrudFieldSpec(key: 'date', label: 'Date (AAAA-MM-JJ)', required: true),
        CrudFieldSpec(key: 'month', label: 'Mois'),
        CrudFieldSpec(key: 'status', label: 'Statut', options: ['paye', 'en_attente', 'partiel']),
      ],
      titleBuilder: (r) {
        final amount = (r['amount'] is num)
            ? (r['amount'] as num)
            : num.tryParse('${r['amount']}') ?? 0;
        return '${formatMoney(amount)} · ${r['type'] ?? 'scolarite'}';
      },
      subtitleBuilder: (r) => 'Élève ${r['student_id'] ?? '-'} · ${r['method'] ?? '-'} · ${r['date'] ?? ''}',
      badgeBuilder: (r) => (r['status'] ?? '').toString(),
    );
  }
}

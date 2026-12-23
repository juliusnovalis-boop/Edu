import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/network/providers.dart';
import '../../shared/widgets/generic_crud_page.dart';

/// Valeurs `recipient_type` strictement autorisées par `POST /api/data/messages`
/// (`src/app/api/data/[table]/route.ts:218` : `new Set(["student", "teacher", "parent"])`).
/// `ADMIN` n'est pas pris en charge par le contrat serveur.
const List<String> kMessageRecipientTypes = <String>[
  'student',
  'parent',
  'teacher',
];

const Map<String, String> kMessageRecipientLabels = <String, String>{
  'student': 'Élève',
  'parent': 'Parent',
  'teacher': 'Enseignant',
};

String messageRecipientLabel(Object? raw) {
  final key = (raw ?? '').toString();
  return kMessageRecipientLabels[key] ?? key;
}

class MessagingPage extends ConsumerWidget {
  const MessagingPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(authControllerProvider).user;
    final canAnnounce = user?.can('announcements.manage') ?? false;
    final canAssign = user?.can('assignments.manage') ?? false;

    return DefaultTabController(
      length: 4,
      child: Column(
        children: [
          const Material(
            color: Colors.white,
            child: TabBar(
              isScrollable: true,
              tabs: [
                Tab(icon: Icon(Icons.forum_outlined), text: 'Messages'),
                Tab(icon: Icon(Icons.campaign_outlined), text: 'Annonces'),
                Tab(icon: Icon(Icons.event_outlined), text: 'Calendrier'),
                Tab(icon: Icon(Icons.assignment_outlined), text: 'Devoirs'),
              ],
            ),
          ),
          Expanded(
            child: TabBarView(
              children: [
                GenericCrudPage(
                  title: 'Messages',
                  subtitle: 'Échanges internes unitaires sécurisés (ANO-02/ANO-04).',
                  table: 'messages',
                  icon: Icons.forum_outlined,
                  canWrite: user?.can('communication.use') ?? false,
                  fields: const [
                    CrudFieldSpec(key: 'recipient_id', label: 'ID destinataire', required: true),
                    CrudFieldSpec(
                      key: 'recipient_type',
                      label: 'Type de destinataire',
                      options: kMessageRecipientTypes,
                      optionLabels: kMessageRecipientLabels,
                    ),
                    CrudFieldSpec(key: 'subject', label: 'Objet', required: true),
                    CrudFieldSpec(key: 'body', label: 'Message', required: true),
                  ],
                  titleBuilder: (r) => (r['subject'] ?? 'Message').toString(),
                  subtitleBuilder: (r) => (r['body'] ?? '').toString(),
                  badgeBuilder: (r) => messageRecipientLabel(r['recipient_type']),
                ),
                GenericCrudPage(
                  title: 'Annonces',
                  subtitle: 'Communications officielles de l\'établissement.',
                  table: 'announcements',
                  icon: Icons.campaign_outlined,
                  canWrite: canAnnounce,
                  fields: const [
                    CrudFieldSpec(key: 'title', label: 'Titre', required: true),
                    CrudFieldSpec(key: 'body', label: 'Contenu', required: true),
                    CrudFieldSpec(key: 'audience', label: 'Public', options: ['all', 'teachers', 'parents', 'students']),
                    CrudFieldSpec(key: 'priority', label: 'Priorité', options: ['normale', 'importante', 'urgente']),
                  ],
                  titleBuilder: (r) => (r['title'] ?? '').toString(),
                  subtitleBuilder: (r) => (r['body'] ?? '').toString(),
                  badgeBuilder: (r) => (r['audience'] ?? '').toString(),
                ),
                GenericCrudPage(
                  title: 'Calendrier',
                  subtitle: 'Événements scolaires et réunions.',
                  table: 'events',
                  icon: Icons.event_outlined,
                  canWrite: canAnnounce,
                  fields: const [
                    CrudFieldSpec(key: 'title', label: 'Titre', required: true),
                    CrudFieldSpec(key: 'type', label: 'Type', options: ['reunion', 'examen', 'fete', 'vacances', 'autre']),
                    CrudFieldSpec(key: 'start_date', label: 'Début (AAAA-MM-JJ)', required: true),
                    CrudFieldSpec(key: 'end_date', label: 'Fin (AAAA-MM-JJ)'),
                    CrudFieldSpec(key: 'description', label: 'Description'),
                  ],
                  titleBuilder: (r) => (r['title'] ?? '').toString(),
                  subtitleBuilder: (r) => '${r['start_date'] ?? '-'} → ${r['end_date'] ?? r['start_date'] ?? '-'}',
                  badgeBuilder: (r) => (r['type'] ?? '').toString(),
                ),
                GenericCrudPage(
                  title: 'Devoirs',
                  subtitle: 'Travaux à faire et échéances par classe.',
                  table: 'assignments',
                  icon: Icons.assignment_outlined,
                  canWrite: canAssign,
                  fields: const [
                    CrudFieldSpec(key: 'title', label: 'Titre', required: true),
                    CrudFieldSpec(key: 'class_id', label: 'ID classe', required: true),
                    CrudFieldSpec(key: 'subject_id', label: 'ID matière'),
                    CrudFieldSpec(key: 'due_date', label: 'Échéance (AAAA-MM-JJ)'),
                    CrudFieldSpec(key: 'description', label: 'Consignes'),
                  ],
                  titleBuilder: (r) => (r['title'] ?? '').toString(),
                  subtitleBuilder: (r) => 'Classe ${r['class_id'] ?? '-'} · Échéance ${r['due_date'] ?? '-'}',
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

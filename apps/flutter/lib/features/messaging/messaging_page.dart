import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/network/providers.dart';
import '../../shared/widgets/generic_crud_page.dart';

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
                  subtitle: 'Échanges internes scopés à votre établissement.',
                  table: 'messages',
                  icon: Icons.forum_outlined,
                  canWrite: user?.can('communication.use') ?? false,
                  fields: const [
                    CrudFieldSpec(key: 'recipient_id', label: 'ID destinataire', required: true),
                    CrudFieldSpec(key: 'subject', label: 'Objet', required: true),
                    CrudFieldSpec(key: 'content', label: 'Message', required: true),
                  ],
                  titleBuilder: (r) => (r['subject'] ?? 'Message').toString(),
                  subtitleBuilder: (r) => (r['content'] ?? '').toString(),
                ),
                GenericCrudPage(
                  title: 'Annonces',
                  subtitle: 'Communications officielles de l\'établissement.',
                  table: 'announcements',
                  icon: Icons.campaign_outlined,
                  canWrite: canAnnounce,
                  fields: const [
                    CrudFieldSpec(key: 'title', label: 'Titre', required: true),
                    CrudFieldSpec(key: 'content', label: 'Contenu', required: true),
                    CrudFieldSpec(key: 'target_role', label: 'Public', options: ['ALL', 'TEACHER', 'PARENT', 'STUDENT']),
                  ],
                  titleBuilder: (r) => (r['title'] ?? '').toString(),
                  subtitleBuilder: (r) => (r['content'] ?? '').toString(),
                ),
                GenericCrudPage(
                  title: 'Calendrier',
                  subtitle: 'Événements scolaires et réunions.',
                  table: 'events',
                  icon: Icons.event_outlined,
                  canWrite: canAnnounce,
                  fields: const [
                    CrudFieldSpec(key: 'title', label: 'Titre', required: true),
                    CrudFieldSpec(key: 'date', label: 'Date (AAAA-MM-JJ)', required: true),
                    CrudFieldSpec(key: 'location', label: 'Lieu'),
                    CrudFieldSpec(key: 'description', label: 'Description'),
                  ],
                  titleBuilder: (r) => (r['title'] ?? '').toString(),
                  subtitleBuilder: (r) => '${r['date'] ?? '-'} · ${r['location'] ?? ''}',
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

# Notifications de convocation — design

Date : 2026-11-29. Statut : validé.

## Intention

Quand un coach inscrit un judoka à une compétition club (convocation, CONV-001 à CONV-005), la famille est prévenue sur son téléphone et répond « Présent » ou « Absent » sans attendre d'ouvrir l'application. Succès : le coach a moins de réponses manquantes à relancer.

## Objectifs

- Une notification à chaque nouvelle inscription d'un judoka à une compétition club (création ou « Modifier ou ajouter des judokas »).
- Toucher la notification ouvre l'écran de la compétition avec « Présent » / « Absent ».
- Activation volontaire, appareil par appareil.
- **Fonctionne sur iPhone et sur Android** (exigence explicite).

## Hors périmètre (cette étape)

- Rappel avant la date limite (étape 2, tâche planifiée quotidienne).
- Autres événements (résultats, rattachements).
- E-mail et SMS.

## Anti-objectifs

- Demander l'autorisation à l'ouverture de l'application.
- Bloquer ou ralentir l'enregistrement du coach si un envoi échoue.
- Notifier une personne non concernée.
- Confier des données à un prestataire tiers.

## Contraintes

- iPhone : iOS/iPadOS 16.4 minimum, Ayumi ajoutée à l'écran d'accueil (manifeste `display: standalone`, déjà en place). Dans Safari sans installation, le push n'existe pas.
- Android : Chrome, Firefox, Samsung Internet, installée ou non.
- La demande d'autorisation part d'un geste de l'utilisateur (exigé par Safari iOS).
- Chaque push reçu affiche une notification (`showNotification`) : iOS révoque l'abonnement d'un site qui reçoit des push silencieux.
- `VAPID_SUBJECT` est une URL `mailto:` ou `https:` valide (Apple refuse sinon).
- Une paire de clés VAPID et une table par environnement, rien de partagé entre dev et prod (CFG-011).
- Pas de boîte de dialogue native du navigateur.

## Approches

| Approche | Pour | Contre | Décision |
|---|---|---|---|
| A. Web Push standard avec `web-push` | Aucun tiers, données dans Supabase, code court et testable | Une dépendance serveur | **Retenue** |
| B. Web Push codé à la main (`node:crypto`) | Zéro dépendance | Chiffrement RFC 8291 et VAPID à maintenir, pannes silencieuses | Écartée |
| C. Prestataire (OneSignal, FCM) | Tableau de bord, statistiques | SDK client, identifiants d'appareils de familles et de mineurs chez un tiers (RGPD), hors architecture Vercel + Supabase | Écartée |

## Décidé avec l'utilisateur

- Destinataires : les parents liés à l'enfant (`parent_judokas`) et le judoka lui-même s'il a un compte, sur chaque appareil abonné.
- Déclencheur : uniquement les participations nouvellement créées dans `saveClubCompetition` (`core/services/club-competitions.service.ts`, tableau `created`). Rien pour un judoka déjà inscrit, ni pour une modification de date ou de lieu.
- Texte : titre « Convocation : <compétition>, <date> » ; corps « Confirmez la présence de <Prénom> avant le <date limite> » (« Confirmez votre présence… » pour le judoka).
- Activation par un bouton ; sur iPhone non installé, le bouton explique d'abord l'ajout à l'écran d'accueil.

## Choix de conception (validés)

1. Table `push_subscriptions` : `endpoint` (clé primaire), `id_judoka` (compte, `on delete cascade`), `p256dh`, `auth`, `created_at`, `last_success_at`. Ajoutée au schéma unique, idempotente.
2. RPC `subscribePush` / `unsubscribePush`. La clé publique VAPID est fournie au client avec sa configuration.
3. Envoi en parallèle, attendu au plus ~3 s avant de répondre (Vercel peut arrêter la fonction après la réponse). Échecs ignorés pour le coach ; un appareil en 404/410 est supprimé.
4. Compétition dont la date est passée : pas d'envoi.
5. Sans date limite : notification envoyée, corps sans « avant le ».
6. Déconnexion : désabonnement de l'appareil (téléphone partagé).
7. Bouton dans le menu du compte (« Notifications : activer »), et une ligne « Être prévenu des prochaines convocations » dans le bloc « Convocation » tant que l'appareil n'est pas abonné.
8. Variables `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` par projet Vercel (Terraform si le module gère les variables).
9. Documentation : retirer « push » du hors périmètre de `docs/prd.md` ; règles `NOTIF-001…` dans `docs/spec.md` ; table, variables et flux dans `docs/spec-tech.md`.

## Laissé au constructeur

- Libellés exacts du guide d'installation iPhone.
- Icône et badge de notification (icônes existantes `assets/icons/`).

## Validation

- Tests unitaires : destinataires, aucun envoi pour participation existante ou compétition passée, purge 404/410, enregistrement jamais bloqué.
- `npm test`.
- Captures avant/après à 375 px et desktop (menu du compte, bloc « Convocation »).
- Réception réelle en dev sur un iPhone (application installée) et sur un Android : à faire par l'utilisateur, l'agent ne dispose pas de ces appareils. Vérification agent : Chrome desktop.

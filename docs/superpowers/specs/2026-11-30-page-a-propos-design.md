# Page « À propos d'Ayumi » — design

Date : 2026-11-30. Statut : validé.

## Objectif

Expliquer aux parents, avant même la connexion, le sens du nom Ayumi, l'intérêt d'installer l'application sur le téléphone (mode PWA) et comment l'installer, sur iPhone et sur Android.

## Approches

| Approche | Pour | Contre | Décision |
|---|---|---|---|
| A. Page publique `/a-propos` sans JS | Simple, modèle `/confidentialite` | Pas d'installation en un toucher sur Android | Écartée |
| B. Page publique `/a-propos` + bouton « Installer Ayumi » (`beforeinstallprompt`) | Installation en un toucher sur Android (Chrome, Samsung Internet), rien de perdu sur iPhone | ~20 lignes de JS dans la page | **Retenue** |
| C. Écran Vue dans l'application | Intégré | Sortir l'écran du parcours de connexion, toucher la navigation | Écartée |

## Décisions

- `api/about.js` rend la page (modèle `api/privacy.js`), route `/a-propos` dans `vercel.json`, accessible sans connexion, servie par le réseau (le service worker n'intercepte pas).
- Contenu : sens du nom (歩み, « la marche, le cheminement » : la progression pas à pas de l'enfant), trois raisons d'installer (convocations, ouverture en un geste en plein écran, réponse en quelques secondes), pas-à-pas iPhone (Safari, Partager → « Sur l'écran d'accueil » → « Ajouter », ouvrir depuis l'icône, puis « Notifications : activer », iOS 16.4 minimum) et Android (Chrome, menu ⋮ → « Installer l'application » ou « Ajouter à l'écran d'accueil », puis notifications), lien « Retour à Ayumi ».
- Bouton « Installer Ayumi » visible uniquement après `beforeinstallprompt` ; il appelle `prompt()`.
- La section du téléphone détecté passe en premier ; si inconnu, iPhone puis Android. En mode installé (`display-mode: standalone` ou `navigator.standalone`), « Ayumi est déjà installée sur ce téléphone » remplace le pas-à-pas.
- Liens : écran de connexion « Pourquoi installer Ayumi ? » ; menu du compte « À propos d'Ayumi » ; boîte iPhone seulement si la confirmation partagée le permet simplement.
- Styles : CSS de l'application et tokens `:root` uniquement. Pas de nouvelle dépendance.

## Validation

- Tests : `200` sans connexion, sens du nom et deux procédures présents, liens de connexion et du menu présents.
- Playwright : bouton caché sans `beforeinstallprompt`, visible et appelant `prompt()` avec un événement simulé.
- Captures avant/après 375 px et desktop (connexion, menu du compte, page).
- `npm test`, mise à jour `docs/spec.md` et `docs/spec-tech.md`.

# Day watch

Widget Windows flottant qui affiche **l'agenda du jour** en continu, par-dessus les autres fenêtres. Il regroupe plusieurs agendas (Gmail, Outlook.com, Hotmail…) à partir de leurs **liens iCal secrets**, en lecture seule.

![Icône](app-icon.svg)

## Fonctionnalités (version 1)

- Fenêtre sans bordure, **toujours au premier plan** (désactivable), déplaçable, redimensionnable ; position et taille mémorisées ; recentrée si l'écran a été débranché.
- Vue du jour sur **24 heures** : chaque rendez-vous est placé selon son horaire réel ; la plage **9 h – 22 h** (réglable dans les réglages) remplit la hauteur du widget, on fait défiler pour voir le reste. Les rendez-vous simultanés se partagent la largeur en colonnes ; un titre trop long pour la place est coupé.
- Événements « journée entière » et rendez-vous de plusieurs jours en haut, rendez-vous passés grisés, rendez-vous **en cours** mis en avant avec le temps restant, **prochain** rendez-vous « dans X min ».
- Barre « maintenant » : l'heure affichée change chaque minute, mais la position de la barre et les statuts ne sont recalculés que **toutes les 5 minutes** (alignées sur 10:00, 10:05…), pour ne rien coûter au PC.
- Navigation jour précédent / suivant ; retour automatique sur aujourd'hui et sur la plage horaire réglée après 5 min d'inactivité ; passage au jour suivant à minuit.
- Détails d'un rendez-vous au clic : titre complet, lieu, description, bouton **Rejoindre la visio** (Meet, Teams, Zoom, Webex…). Échap pour fermer.
- Liste **À faire** sous l'agenda, sans date : bouton « Nouvel élément » (Entrée pour enchaîner les ajouts, Échap pour fermer) ; un élément coché disparaît, avec quelques secondes pour **Annuler**. Un clic sur un texte le modifie (Entrée pour valider, Échap pour annuler) ; maintenir le clic sur une ligne et glisser la déplace (Alt+↑ / Alt+↓ au clavier, depuis la case). La liste s'ajoute sous l'agenda sans le rétrécir : la fenêtre s'allonge vers le bas (vers le haut si elle est calée en bas de l'écran) ; redimensionner la fenêtre à la main change la hauteur de l'agenda.
- Autant d'agendas que voulu, chacun avec un nom, une couleur et un interrupteur ; bouton « Tester » pour vérifier un lien.
- Actualisation **toutes les 15 minutes** (réglable de 5 à 60 min) et à la demande ; nouvelle tentative après 2 min en cas d'erreur ; resynchronisation au réveil du PC.
- **Copie locale** de chaque agenda : affichage hors ligne ; un agenda en erreur est signalé sans bloquer les autres.
- Récurrences, exceptions, occurrences annulées, invitations refusées (masquables), fuseaux horaires (y compris les noms Windows d'Outlook), changements d'heure.
- Icône près de l'horloge : afficher/masquer, épingler, actualiser, réglages, quitter. Lancement au démarrage de Windows. Une seule instance à la fois.
- Thème clair/sombre selon Windows, opacité du fond réglable.

## Installer

Lancer `Day watch_<version>_x64-setup.exe`, par exemple `Day watch_1.0.0_x64-setup.exe` (installation pour l'utilisateur courant, sans droits administrateur), puis ouvrir **Réglages** depuis le widget ou l'icône près de l'horloge et coller les liens iCal.

### Où trouver les liens iCal

- **Gmail / Google Agenda** (calendar.google.com) : ⚙️ Paramètres → clic sur l'agenda dans la colonne de gauche → *Intégrer l'agenda* → *Adresse secrète au format iCal*.
- **Outlook.com / Hotmail** (outlook.live.com) : ⚙️ Paramètres → Calendrier → *Calendriers partagés* → *Publier un calendrier* → *Peut afficher tous les détails* → Publier → lien *ICS*.

## Confidentialité

- Les liens iCal donnent accès en lecture aux rendez-vous : ils sont stockés **uniquement sur ce PC**, dans `%APPDATA%\com.daywatch.widget\config.json`, jamais dans ce dépôt.
- Les copies locales des agendas sont dans `%LOCALAPPDATA%\com.daywatch.widget\feeds\`.
- La liste À faire est enregistrée sur ce PC seulement, dans `%APPDATA%\com.daywatch.widget\todos.json`.
- Les liens n'apparaissent dans aucun message d'erreur ni journal. Aucune donnée n'est envoyée ailleurs qu'aux serveurs des agendas eux-mêmes.
- En cas de fuite d'un lien, le réinitialiser depuis Google ou Outlook.

## Versions

Numéro `MAJEUR.MINEUR.CORRECTIF`, augmenté à chaque intégration dans `main` :

- **majeur** (1.0.0 → 2.0.0) : grande nouvelle version ;
- **mineur** (1.0.0 → 1.1.0) : nouvelle fonctionnalité ;
- **correctif** (1.0.0 → 1.0.1) : correction de bug.

Quand un chiffre augmente, ceux qui le suivent repartent à 0 : 1.2.3 → 1.3.0 pour une fonctionnalité, 1.3.0 → 2.0.0 pour une nouvelle version majeure.

Le numéro est écrit dans `package.json`, `src-tauri/tauri.conf.json` et `src-tauri/Cargo.toml` (les fichiers `package-lock.json` et `Cargo.lock` suivent). Chaque version porte un tag git `vX.Y.Z`. La 1.0.0 regroupe tout ce qui a été fait jusqu'ici.

## Développement

Prérequis : Node.js 20+, Rust (via rustup, chaîne MSVC), Visual Studio Build Tools (C++), WebView2 (inclus dans Windows 11).

```powershell
npm install
npm run tauri dev      # lance l'app avec rechargement à chaud
npm run dev            # interface seule dans un navigateur, avec des données de démo
npm test               # tests de lecture iCal, d'affichage et de minuterie
npm run check          # vérification des types
npm run tauri build    # installeur dans src-tauri/target/release/bundle/nsis/
```

`cargo test` (dans `src-tauri/`) lance les tests de la partie native.

### Organisation

| Dossier | Rôle |
|---|---|
| `src-tauri/src/` | Partie native (Rust) : fenêtre, icône près de l'horloge, réglages, liste à faire, téléchargement et copie locale des agendas |
| `src/lib/` | Lecture iCal (`ical.ts`, `timezones.ts`), calculs d'affichage (`agenda.ts`, `timeline.ts`), synchronisation (`store.ts`), minuteries (`clock.ts`), liste à faire (`todos.ts`) |
| `src/widget/` | Le widget |
| `src/settings/` | La fenêtre des réglages |
| `tests/fixtures/` | Agendas iCal fictifs pour les tests |

Technologies : [Tauri 2](https://tauri.app), [Svelte 5](https://svelte.dev), TypeScript, [ical.js](https://github.com/kewisch/ical.js).

## Prochaines versions

Notifications avant un rendez-vous, mode compact « prochain rendez-vous », clic traversant, raccourci clavier global, connexion aux API Google / Microsoft pour les agendas partagés sans lien iCal, liens stockés dans le Gestionnaire d'identification Windows.

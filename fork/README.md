# Shaseo : maintenance du fork

Shaseo est un espace de travail pour agents de code, auto-hébergé. Le code vient de deux projets
amont : Paseo (getpaseo/paseo), suivi à chaque release stable, et une base intermédiaire reconstruite
sur Paseo dont Shaseo a repris les fonctions (remote `otto`). Shaseo porte sa propre identité et
n'utilise aucun service hébergé par un tiers.

## Organisation

- Branche `main` : c'est elle qui est construite, publiée (https://github.com/ShaNouhAr/shaseo) et
  déployée.
- Remote `paseo` : https://github.com/getpaseo/paseo. Ses tags sont rangés sous
  `refs/upstream-tags/paseo/*` (ils portent les mêmes noms que d'anciens tags de l'autre remote, d'où
  l'espace séparé). Seuls les tags stables vX.Y.Z sont suivis.
- Remote `otto` : la base intermédiaire, au cas où elle publierait encore quelque chose.
- Version de Shaseo = version de Paseo sur laquelle il est basé (ex. 0.18.2) : les montées de version de
  Paseo fusionnent sans conflit. La base enregistrée est dans `scripts/otto/paseo-base.json` et
  `OTTO_PASEO_BASE_VERSION` (`packages/protocol/src/otto/identity.ts`).
- Identité : produit « Shaseo », commande `shaseo`, données `~/.shaseo`, dossier de projet `.shaseo/`,
  fichier de projet `shaseo.json`, schéma `shaseo://`, serveur MCP `shaseo` (outils `mcp__shaseo__*`),
  variables `SHASEO_*` (les anciennes `OTTO_*` restent lues), port 6868, identifiants
  `fr.shanouhar.shaseo*`. Les valeurs vivent dans `packages/protocol/src/otto/identity.ts`.
- Organisation interne inchangée : les modules hérités de la base intermédiaire gardent leurs dossiers
  `otto/`, leurs noms de code et leurs balises `OTTO(<seam>)` (ce que voit un développeur, pas un
  utilisateur). Ça garde les fusions lisibles.

## Les trois couches de modifications

1. Paseo : le code amont, à ne pas modifier sans balise.
2. La base intermédiaire : chaque modification d'un fichier Paseo porte un commentaire `OTTO(<seam>)`,
   son code est dans des fichiers à lui (`src/otto/`, `packages/otto-*`). Liste : `npm run otto:seams`.
3. Shaseo : ses propres modifications portent `FORK(<seam>)` et vivent autant que possible dans des
   fichiers à lui (`fork/`, `packages/server/src/server/fork/`, `plugins/antigravity-usage-source/`).
   Liste : `node fork/seams.mjs --verbose`. Toute nouvelle modif doit suivre cette règle et être ajoutée à
   la liste ci-dessous, sinon `node fork/seams.mjs --check` échoue.

Seams du fork :

- `FORK(shaseo-connectors)` : coffre chiffré et connecteurs natifs dans les modules `shaseo/`.
- `FORK(identity)` : l'identité Shaseo (valeurs de `identity.ts`, variables `SHASEO_*` dans
  `packages/protocol/src/otto/environment.ts`, textes, docs, image Docker, NOTICE, README). Aucun service
  hébergé par défaut : ni relais, ni service de connexion des connecteurs (`SHASEO_CONNECTOR_AUTH_URL`
  pour le sien, `packages/auth-service`).
- `FORK(relay)` : pas de relais par défaut ; sans `SHASEO_RELAY_ENDPOINT` le relais reste éteint. Le
  relais auto-hébergé est dans `fork/relay/` (voir « Relais »).
- `FORK(web-pages)` : l'appli web statique des liens d'appairage, publiée sur GitHub Pages
  (`fork/web/publish-pages.sh`, chemin `/shaseo` via `SHASEO_WEB_BASE_URL` dans `app.config.js`).
- `FORK(sync)` : la mise à jour automatique (`fork/sync-upstream.mjs`, `fork/UPDATE-AGENT.md`).
- `FORK(seams)` : l'inventaire des modifs du fork (`fork/seams.mjs`) ; le contrôle des seams
  (`scripts/otto/seams.mjs`) accepte aussi les balises FORK.
- `FORK(build)` : construction de l'image Docker (`fork/build-image.sh`).
- `FORK(stack)` : un exemple de stack Docker (`fork/stack/`).
- `FORK(builtin-plugins)` : liste des plugins intégrés propres au fork
  (`packages/server/src/server/fork/builtin-plugins.ts`, branchée dans
  `packages/server/src/server/plugins/builtin/index.ts`).
- `FORK(antigravity-usage)` : quota Antigravity (agy) dans le panneau d'usage
  (`plugins/antigravity-usage-source/`). Depuis Paseo 0.20, le plugin amont fournit le modèle
  de fournisseur et Shaseo conserve sa source de quota pour Antigravity et Gemini. Lit la session `~/.gemini/antigravity-cli/antigravity-oauth-token`
  sans jamais l'écrire. Pour rafraîchir un jeton expiré, il faut le client OAuth d'agy dans
  l'environnement : `AGY_OAUTH_CLIENT_ID` et `AGY_OAUTH_CLIENT_SECRET` (dans le `.env` de la stack, jamais
  dans le dépôt).
- `FORK(branding)` : le logo Shaseo (le chat sur le terminal). Source unique
  `fork/branding/shaseo-logo.png`, icônes régénérées par `node fork/branding/generate.mjs`
  (favicons avec pastilles d'état, PWA, icône Apple, icônes Expo, notification Android, bureau ; les
  icônes du bureau sont le disque seul sur fond transparent, sans les coins noirs du carré) ;
  le composant d'interface `PaseoLogo` et l'écran de démarrage affichent ce logo. Ces fichiers sont des
  chemins figés de la synchro. Ne pas lancer `scripts/otto/generate-brand-assets.mjs` (ancien logo).
- `FORK(speech-off)` : le module vocal hérité n'est pas branché côté serveur (le moteur vocal de Paseo
  tourne tel quel) ; à reprendre si la voix est un jour utilisée.
- `FORK(desktop-identity)` : l'appli de bureau (`packages/desktop/electron-builder.yml`) : mises à jour
  depuis les releases de ShaNouhAr/shaseo. Son daemon local écoute sur le port 6869
  (`packages/desktop/src/fork/shaseo-desktop-environment.ts`) pour pouvoir tourner à côté d'une autre appli
  qui prend le 6868.
- `FORK(desktop-build)` : construction de l'installeur Windows (`fork/desktop/build-windows.ps1`) et des
  paquets Linux (`fork/desktop/build-linux.sh`).
- `FORK(mobile-identity)` : identité de l'appli mobile (`packages/app/app.config.js`) : paquet
  `fr.shanouhar.shaseo`, sans services Google par défaut (pas de notifications push FCM).
- `FORK(mobile-build)` : construction de l'APK Android (`fork/mobile/build-android.ps1`).
- `FORK(no-crew)` : pas d'équipe ni de profils de départ (Atlas, Sage, Vera, Pixel, Dash, Sprocket,
  « The Shaseo Crew ») : un nouvel hôte démarre sans roster et « Restore missing » n'a rien à ajouter
  (`packages/protocol/src/otto/starter-roster.ts`, les définitions héritées restent pour les fusions). Plus
  d'interface d'équipe : ni sélecteur dans la barre latérale, ni section « Agent team » dans les réglages de
  l'hôte, ni équipe par défaut d'un projet (les modules `otto/agent-profiles/team-select.tsx` et
  `teams-section.tsx` restent, non branchés). Les profils se créent et se choisissent toujours.
- `FORK(sidebar-grid)` : la grille de raccourcis de la barre latérale ne garde pas de case vide pour un
  plugin qui n'affiche rien (`packages/app/src/otto/sidebar/shortcut-grid.tsx`), et le bloc de navigation
  plafonné montre sa barre de défilement (`packages/app/src/components/left-sidebar.tsx`).
- `FORK(profile-lane)` : choisir un modèle dans une conversation passe par `selectChatProfile`, qui tient
  déjà la file des modifications de la conversation ; ses setters (modèle, mode, réflexion, options) s'y
  remettaient en attente derrière elle et bloquaient la conversation jusqu'au redémarrage du daemon. Ils
  s'exécutent désormais dans la file déjà tenue (`packages/server/src/server/agent/agent-manager.ts`).
- `FORK(chat-share)` : partager un chat en direct, en lecture seule, avec quelqu'un qui n'a pas accès à
  l'hôte. Le propriétaire crée un lien (menu de l'onglet du chat, « Partager en direct… »), valable 1 h,
  24 h, 7 jours ou jusqu'à révocation ; le daemon ne garde que le hash du jeton
  (`~/.shaseo/chat-shares.json`, 0600) et révoquer coupe l'invité aussitôt. Le lien
  (`<appli web>/#share=…`) porte l'offre du relais, le jeton et l'id du chat ; l'invité ouvre la page
  `/share` de l'appli web, passe par le relais (chiffré de bout en bout) et se présente avec
  `auth: { kind: "share" }`. Sa session n'a aucune permission du daemon : une liste fermée de messages,
  tous liés à ce seul chat par son id exact, et un garde-fou sur les écritures brutes du websocket
  (`packages/server/src/server/fork/chat-share/`, `packages/protocol/src/fork/chat-share.ts`,
  `packages/app/src/fork/chat-share/`). Les permissions du daemon restent globales : ce n'est pas un
  début de permissions par ressource. Il faut le relais actif pour créer un lien.
- `FORK(turn-tokens)` : à côté de l'indicateur d'activité d'un chat, les tokens générés par le tour en cours
  et le débit (« 1.2k tokens · 48 tok/s »), activé par défaut (Réglages → Chat). Claude ne donne le compte
  exact qu'à la fin de chaque appel au modèle : entre deux, le daemon l'estime depuis le texte reçu (environ
  4 caractères par token) et l'envoie au plus une fois par seconde dans `lastUsage.turnOutputTokens`, effacé à
  la fin du tour (`packages/server/src/server/fork/turn-tokens/`). Le débit couvre les dernières secondes de
  génération et disparaît pendant les appels d'outils (`packages/app/src/fork/turn-tokens/`). Les autres
  fournisseurs n'envoient pas ce compte : rien ne s'affiche pour eux.
- `FORK(usage-labels)` : le résumé d'usage en bas de la barre latérale garde le nom de chaque fenêtre
  (« 66 %/5h · 6 %/hebdo », « /mois », « /wk » en anglais). Claude, OpenAI et Antigravity sont affichés
  en premier dans cet ordre. Quand la place manque, les comptes passent à la ligne par groupe
  (`packages/app/src/usage/pinned.ts`, `sidebar-item.tsx`, `packages/app/src/fork/usage-labels/`).
- `FORK(llamaswap-reasoning)` : le catalogue du fournisseur compatible OpenAI lit aussi les niveaux de
  raisonnement que llama-swap publie sous `meta.llamaswap.reasoning_efforts` ou `meta.reasoning_efforts`
  (`packages/plugin/src/otto/openai/server/catalog.ts`).
- `FORK(shell-cancel)` : hors Windows, une commande shell du fournisseur compatible OpenAI tourne dans son
  propre groupe de processus. L'annulation tue tout le groupe et ferme ses sorties, même si un descendant
  détaché les garde ouvertes (`packages/plugin/src/otto/openai/server/tools.ts`).
- `FORK(stream-idle-timeout)`, `FORK(stream-retry)`, `FORK(context-recovery)`, `FORK(context-calibration)` :
  robustesse du flux du fournisseur compatible OpenAI, pour les serveurs locaux (`completions.ts`,
  `session.ts`, `http.ts`, `compaction.ts` dans `packages/plugin/src/otto/openai/server/`). `timeoutMs` ne
  coupe plus qu'un flux resté muet aussi longtemps ; une requête vivante a droit à une heure. Une connexion
  fermée avant la fin est relancée une fois, après 3 s, le temps qu'un llama-server planté redémarre. Un
  contexte plein (HTTP 400 `exceed_context_size_error` / `context_length_exceeded`, ou
  `finish_reason: "length"` sans limite de sortie demandée) compacte l'historique puis relance, sauf si la
  compaction automatique est coupée. L'estimation à 4 caractères par token qui déclenche la compaction est corrigée par
  le nombre de tokens de prompt que l'endpoint renvoie (facteur entre 1 et 4).
- `FORK(unlimited-rounds)` : `maxToolRounds` à 0 = pas de limite de tours d'outils pour une connexion du
  fournisseur compatible OpenAI (plafond configurable porté de 100 à 1000). Un modèle qui refait 8 fois de suite
  les mêmes appels d'outils avec les mêmes résultats est arrêté (`session.ts`, `shared/settings.ts` dans
  `packages/plugin/src/otto/openai/`).
- `FORK(app-updates)` : sur toutes les plateformes, l'appli prévient à l'ouverture qu'une version plus
  récente est publiée, et Réglages → À propos → « Mises à jour de Shaseo » permet de vérifier et de mettre à
  jour (`packages/app/src/fork/app-updates/`). Les builds d'une release gardent le même numéro de version :
  l'appli compare donc des commits, le sien (écrit à la construction par `fork/release/build-info.cjs`,
  ou `SHASEO_BUILD_COMMIT` / `SHASEO_BUILD_COMMITTED_AT` sans git) et celui de sa plateforme dans
  `fork/release/builds.json`, lu sur `main`. Après chaque publication :
  `node fork/release/record-builds.mjs <commit> android windows linux web`, puis commit et push. Le web se
  recharge ; ailleurs, le bouton ouvre le téléchargement (APK, installeur, page de la release).
- `FORK(message-times)` : chaque message du chat affiche sa date et son heure en permanence (« 8 déc., 00:15 »,
  l'année si ce n'est pas l'année en cours) : sous le message de l'utilisateur, et dans le pied de la réponse de
  l'IA, à côté de la durée du tour (`packages/app/src/fork/message-times/`, `components/message.tsx`). Les
  boutons du message de l'utilisateur restent au survol.
- `FORK(connection-mcp)` : une connexion du fournisseur compatible OpenAI peut déclarer ses propres
  serveurs MCP (`mcpServers` : `url` en HTTP streamable, `preapprove` = outils lancés sans demander), ajoutés
  à chaque chat qu'elle ouvre (`packages/plugin/src/otto/openai/server/connection-mcp.ts`). Un serveur du chat
  du même nom garde la priorité. Les alias hérités (`agents.providers.<id>` de `shaseo-config.json`, comme
  `pc-shanouhar`) acceptent la même clé. Pas encore de formulaire dans l'appli : se règle dans le fichier.
- `FORK(model-residency)` : quand le modèle d'un chat est servi par llama-swap, un interrupteur du composer
  le charge ou le décharge sur son hôte (`plugins/otto-openai-compatible-provider/`, fichiers
  `model-residency`). Le daemon appelle l'URL de la connexion, jamais une URL venue de l'appli, et ne décharge
  que le modèle nommé (`POST /api/models/unload/<modèle>`). Le chargement part en arrière-plan
  (`GET /upstream/<modèle>/health`) et l'interrupteur suit l'état jusqu'à ce que le modèle soit prêt.
- `FORK(web-tools)` : service MCP de recherche web gratuite pour les modèles locaux (`fork/web-tools/`,
  déployé en stack `/opt/stacks/web-tools`, sans port publié, `http://web-tools:8000/mcp` sur le réseau
  `proxy`). `web_search` interroge SearXNG, `web_fetch` lit une page ou un PDF en Markdown par tranches,
  passe par FlareSolverr sur une page Cloudflare et refuse les adresses privées sauf `ALLOW_PRIVATE`. Aucun
  appel à un LLM. Les tableaux larges perdent leurs colonnes et lignes vides (un tableau sans cellule vide
  reste identique) ; l'en-tête d'une page donne `Published` / `Updated` d'après ses métadonnées (htmldate),
  sans les 1er janvier tirés d'une simple année. Tests : `fork/web-tools/tests/` (voir l'en-tête de
  `requirements-test.txt`).
- `FORK(typecheck)` : petites déclarations de types nécessaires à la vérification de l'app
  (`packages/app/src/types/fork-which.d.ts`).

## Mettre à jour

Depuis le dépôt, sur `main` propre :

    node fork/sync-upstream.mjs status      # quoi de neuf (code 10 = mise à jour dispo)
    node fork/sync-upstream.mjs paseo       # fusionne la dernière release stable de Paseo
    node fork/sync-upstream.mjs otto        # fusionne les nouveaux commits de la base intermédiaire

Le script crée une branche `sync/...`, fusionne, règle seul le mécanique (chemins figés, lockfile,
versions des package.json), puis :

- s'il reste des conflits, il s'arrête (code 2) : on les résout en suivant `fork/UPDATE-AGENT.md` (écrit
  pour qu'un agent le fasse), puis `node fork/sync-upstream.mjs continue` ;
- sinon, ou après `continue` : enregistre la nouvelle base Paseo, aligne les versions, régénère le
  lockfile, lance `npm ci`, les contrôles de seams, les typechecks (serveur, CLI, app, desktop), les tests
  des plugins intégrés, committe la fusion, avance `main` et construit l'image `shaseo`.

Les contrôles lourds tournent dans un conteneur à part, `shaseo-checks:node24`, limité à 5 Go
(`SHASEO_CHECK_MEMORY`) : jamais dans le conteneur du daemon, dont la limite mémoire est partagée avec les
agents (un `npm ci` y a déjà déclenché l'OOM killer). Le dépôt y est monté au même chemin. Le hook
pre-commit local est borné par `lefthook-local.yml` (non versionné).

Options : `--no-checks`, `--no-build`, `--push` (pousse `main` sur `origin`). `abort` annule une mise à
jour en cours.

Chemins figés (jamais repris de l'amont, ils restent tels quels sur `main`, supprimés compris) : site web,
store, CI amont, nix/flake, READMEs, changelogs, scripts de release npm, icônes, connaissance de projet
amont (`.otto/`). Shaseo ne publie ni site, ni paquets npm, ni applis dans les stores.

## Image et déploiement

`fork/build-image.sh` construit `shaseo:<version>`, `shaseo:<version>-<commit>` et `shaseo:latest`
(daemon + interface web, sans les CLI d'agents ; utilisateur `shaseo`, données `/home/shaseo/.shaseo`) en
étapes bornées en mémoire :

1. `git archive HEAD` dans `/opt/stacks/.shaseo-build/src` (le commit, pas l'arbre de travail : committer
   d'abord) ;
2. la sonde .NET de l'éditeur, publiée dans un conteneur SDK .NET limité à 3 Go (réutilisée si
   inchangée) ;
3. `npm ci` et les paquets (`publish-release-packages.mjs --pack-only`, portée `@shaseo/*`) dans un
   conteneur Node limité à `SHASEO_BUILD_MEMORY` (6500m par défaut) ;
4. l'image finale (`fork/docker/runtime.Dockerfile`), qui installe ces paquets.

`fork/stack/` contient un exemple de stack (image + CLI d'agents, compose). Déployer une mise à jour :
construire l'image, puis recréer la stack (bouton « Mettre à jour » de Dockge). Pas depuis un chat Shaseo :
recréer le conteneur coupe le chat qui l'a lancé.

### Bascule d'un daemon version 0.9 existant (une fois)

1. Arrêter l'ancien conteneur, sauvegarder son dossier de données (`~/.otto`) et la stack.
2. Renommer les données : `~/.otto` → `~/.shaseo`, puis dans ce dossier `otto.pid` (le supprimer),
   et `otto-config.json` → `shaseo-config.json` s'il existe déjà. Dans chaque projet, le dossier `.otto/`
   (connaissance, artefacts, workflows, planifications) → `.shaseo/`.
3. Garder le chemin de montage du dossier personnel tel qu'il était dans le conteneur (par exemple
   `/home/otto`, avec `HOME` et `SHASEO_HOME` en conséquence) : les chats, projets et sessions des agents
   (Claude, Codex, OpenCode) enregistrent des chemins absolus. Seul le nom du produit change, pas ces
   chemins.
4. Variables : `OTTO_*` → `SHASEO_*` dans le `.env` et le compose (les `OTTO_*` restent lues). Ajouter
   `AGY_OAUTH_CLIENT_ID` / `AGY_OAUTH_CLIENT_SECRET` pour le quota Antigravity, et `SHASEO_RELAY_ENABLED` /
   `SHASEO_RELAY_ENDPOINT` pour le relais.
5. Clients MCP externes : le serveur MCP s'appelle désormais `shaseo` (outils `mcp__shaseo__*`).
6. Démarrer l'image `shaseo` : au premier démarrage le daemon convertit la config 0.9 (copie d'origine
   dans `config.json.otto-0.9.bak` et `otto-0.9-backup/`). Les fournisseurs OpenAI compatibles qui ont une
   liste de modèles fixe (`models`) ou un `order` restent inactifs tant qu'ils ne sont pas recréés dans le
   plugin « OpenAI Compatible API ».

Revenir en arrière : remettre l'ancienne image et restaurer la sauvegarde de l'étape 1.

## Relais

Pas de relais partagé : chacun déploie le sien (`fork/relay/`, un fichier Node compatible avec le
protocole de Paseo, et une petite image). Le trafic est chiffré de bout en bout entre les appareils et le
daemon. Côté daemon : `SHASEO_RELAY_ENABLED=true` et `SHASEO_RELAY_ENDPOINT=<nom>:443`. Les liens
d'appairage ouvrent l'appli web Shaseo publiée sur GitHub Pages (`https://shanouhar.github.io/shaseo`,
ou `SHASEO_APP_BASE_URL`), qui passe par le relais indiqué dans le lien. Détails :
`fork/relay/README.md`.

## Client Windows

Sur une machine Windows avec git, Python 3, le SDK .NET 8 et les outils C++ de Visual Studio :

    powershell -NoProfile -ExecutionPolicy Bypass -File build-windows.ps1 -Root C:\sb -Ref main

Le script télécharge Node 24 dans `C:\sb\node24` (le Node du système n'est pas touché), clone le dépôt
dans `C:\sb\src`, construit l'outil Zoom Recorder dans son venv et dépose dans `C:\sb\out` l'installeur
`Shaseo-Setup-<version>-x64.exe`, son `.blockmap` et `latest.yml`. Ces trois fichiers vont dans la release
GitHub `v<version>` : l'appli installée y cherche ses mises à jour (pas de signature de code, Windows
SmartScreen prévient au premier lancement). `-From <étape>` reprend un build interrompu.

## Client Linux

Sur une machine Linux ou une distro WSL avec git, Node 24, le SDK .NET 8, Python 3 (venv et sa
bibliothèque partagée : `python3-venv` et `libpython3.11` sur Debian), `xz-utils` et `rpm` :

    bash build-linux.sh --root ~/shaseo-build --ref main

Le script clone le dépôt dans `<root>/src`, construit l'outil Zoom Recorder dans son venv et dépose dans
`<root>/out` `Shaseo-x86_64.AppImage`, `Shaseo-<version>-amd64.deb` (Debian, Ubuntu, Zorin),
`Shaseo-<version>-x86_64.rpm` (RHEL, Alma, Rocky, Fedora) et `latest-linux.yml`. Ces quatre fichiers vont
dans la release GitHub `v<version>`, à côté de ceux de Windows. `--from <étape>` reprend un build
interrompu.

## Client Android

Sur la même machine Windows (JDK 17 et SDK Android), après `build-windows.ps1` :

    powershell -NoProfile -ExecutionPolicy Bypass -File build-android.ps1 -Root C:\sb -Ref main

Résultat : `C:\sb\out\Shaseo-<version>-arm64-v8a.apk`, signé avec la clé du fork
(`C:\sb\keys\shaseo-release.jks` et son mot de passe dans `shaseo-release.properties`, créés au premier
lancement). Toutes les mises à jour doivent être signées avec cette même clé : en garder une copie.
L'APK se met à jour en installant le suivant par-dessus.

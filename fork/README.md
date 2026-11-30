# Shaseo : le fork Otto de ShaNouhAr

Ce dépôt est Otto (Draek2077/otto-code, branche main = Otto 0.10, reconstruit sur un Paseo propre)
fusionné avec la dernière version stable de Paseo (getpaseo/paseo), plus quelques ajouts propres au fork.
Le but : garder les fonctions d'Otto, suivre Paseo à chaque release, sans jamais rester bloqué sur une
vieille base.

## Organisation

- Branche `main` : le fork, c'est elle qui est construite et déployée.
- Remote `paseo` : https://github.com/getpaseo/paseo. Ses tags sont rangés sous
  `refs/upstream-tags/paseo/*` (ils portent les mêmes noms que les vieux tags Otto v0.9.x mais pas les
  mêmes commits, d'où l'espace séparé). Seuls les tags stables vX.Y.Z sont suivis.
- Remote `otto` : https://github.com/Draek2077/otto-code (branche main), pour récupérer ce que l'auteur
  d'Otto ajoute encore.
- Version du fork = version de Paseo sur laquelle il est basé (ex. 0.18.1). Comme ça, les montées de
  version de Paseo fusionnent sans conflit. La base Paseo enregistrée est dans
  `scripts/otto/paseo-base.json` et `OTTO_PASEO_BASE_VERSION` (`packages/protocol/src/otto/identity.ts`).
- Identité inchangée : le produit reste « Otto », mêmes dossiers (`~/.otto`), port 6868, commande `otto`,
  serveur MCP `otto`. Les données existantes restent utilisables.

## Les trois couches de modifications

1. Paseo : le code amont, à ne pas modifier sans balise.
2. Otto : chaque modification d'un fichier Paseo porte un commentaire `OTTO(<seam>)`, le code Otto est
   dans des fichiers à lui (`src/otto/`, `packages/otto-*`). Liste : `npm run otto:seams`.
3. Le fork : nos propres modifications portent `FORK(<seam>)` et vivent autant que possible dans des
   fichiers à nous (`fork/`, `packages/server/src/server/fork/`, `plugins/antigravity-usage-source/`).
   Liste : `node fork/seams.mjs --verbose`. Toute nouvelle modif du fork doit suivre cette règle et être
   ajoutée à la liste ci-dessous, sinon `node fork/seams.mjs --check` échoue.

Seams du fork :

- `FORK(sync)` : la mise à jour automatique (`fork/sync-upstream.mjs`, `fork/UPDATE-AGENT.md`).
- `FORK(seams)` : l'inventaire des modifs du fork (`fork/seams.mjs`) ; le contrôle des seams d'Otto
  (`scripts/otto/seams.mjs`) accepte aussi les balises FORK.
- `FORK(build)` : construction de l'image Docker du fork (`fork/build-image.sh`).
- `FORK(stack)` : le Dockerfile et le compose de la stack `/opt/stacks/otto` quand elle tourne sur
  Shaseo (`fork/stack/`).
- `FORK(builtin-plugins)` : liste des plugins intégrés propres au fork
  (`packages/server/src/server/fork/builtin-plugins.ts`, branchée dans
  `packages/server/src/server/plugins/builtin/index.ts`).
- `FORK(antigravity-usage)` : quota Antigravity (agy) dans le panneau d'usage
  (`plugins/antigravity-usage-source/`). Lit la session `~/.gemini/antigravity-cli/antigravity-oauth-token`
  sans jamais l'écrire. Pour rafraîchir un jeton expiré, il faut le client OAuth d'agy dans
  l'environnement : `AGY_OAUTH_CLIENT_ID` et `AGY_OAUTH_CLIENT_SECRET` (dans le `.env` de la stack, jamais
  dans le dépôt). Remplace l'ancien patch `patches/add-antigravity-usage.mjs` de la stack.

- `FORK(branding)` : le logo Shaseo (le chat sur le terminal). Source unique
  `fork/branding/shaseo-logo.png`, icônes régénérées par `node fork/branding/generate.mjs`
  (favicons avec pastilles d'état, PWA, icône Apple, icônes Expo, notification Android, bureau) ;
  le composant d'interface `PaseoLogo` et l'écran de démarrage affichent ce logo. Ces fichiers
  sont des chemins figés de la synchro. Ne pas lancer `scripts/otto/generate-brand-assets.mjs`
  (il remettrait le visage d'Otto).

- `FORK(speech-off)` : la voix d'Otto n'est pas branchée côté serveur (le moteur vocal de Paseo
  tourne tel quel). Le module vocal d'Otto ne correspondait plus au modèle de configuration de
  Paseo 0.18 ; à reprendre si la voix est un jour utilisée.
- `FORK(desktop-identity)` : l'appli de bureau s'appelle Shaseo et s'installe à côté d'Otto desktop
  (`packages/desktop/electron-builder.shaseo.yml` : identifiant, nom, mises à jour depuis les releases
  de ShaNouhAr/shaseo, installeur Windows x64). Son daemon local a son propre dossier `~/.shaseo` et son
  port 6869 (`packages/desktop/src/fork/shaseo-desktop-environment.ts`), pour ne jamais convertir ni
  verrouiller le `~/.otto` d'Otto desktop. Restent ceux d'Otto jusqu'au renommage : le schéma `otto://`,
  la commande `otto` et le nom affiché dans l'appli.
- `FORK(desktop-build)` : construction de l'installeur Windows (`fork/desktop/build-windows.ps1`, à
  lancer sur une machine Windows ; voir « Client Windows » plus bas).
- `FORK(mobile-identity)` : variante `shaseo` de l'appli mobile (`packages/app/app.config.js`) : nom
  Shaseo, paquet `fr.shanouhar.shaseo`, installée à côté d'Otto, sans services Google (pas de
  notifications push FCM).
- `FORK(mobile-build)` : construction de l'APK Android (`fork/mobile/build-android.ps1`, après le
  script Windows ; voir « Client Android »).
- `FORK(typecheck)` : petites déclarations de types nécessaires à la vérification de l'app
  (`packages/app/src/types/fork-which.d.ts`).

Ce qui n'est plus nécessaire grâce à Paseo 0.18 : le patch Fable 5.2 (Paseo connaît Fable 5.2 avec la
CLI Claude >= 2.1.321) et, à terme, le relais `agy-acp-otto.mjs` (Paseo a un fournisseur Antigravity
natif, plugin `antigravity-provider`).

## Mettre à jour

Depuis `/opt/stacks/shaseo`, sur `main` propre :

    node fork/sync-upstream.mjs status      # quoi de neuf (code 10 = mise à jour dispo)
    node fork/sync-upstream.mjs paseo       # fusionne la dernière release stable de Paseo
    node fork/sync-upstream.mjs otto        # fusionne les nouveaux commits d'Otto

Le script crée une branche `sync/...`, fusionne, règle seul le mécanique (chemins figés, lockfile,
versions des package.json), puis :

- s'il reste des conflits, il s'arrête (code 2) : on les résout en suivant `fork/UPDATE-AGENT.md` (c'est
  écrit pour qu'un agent Otto le fasse), puis `node fork/sync-upstream.mjs continue` ;
- sinon, ou après `continue` : enregistre la nouvelle base Paseo, aligne les versions, régénère le
  lockfile, lance `npm ci`, les contrôles de seams, les typechecks serveur et app, les tests des plugins
  intégrés, committe la fusion, avance `main` et construit l'image `shaseo`.

Les contrôles lourds (`npm ci`, compilations, typechecks, tests) tournent dans un conteneur à part,
`shaseo-checks:node24`, limité à 5 Go (`SHASEO_CHECK_MEMORY`) : jamais dans le conteneur Otto, dont la
limite de 8 Go est partagée avec le daemon et ses agents (un `npm ci` y a déjà déclenché l'OOM killer).
Le dépôt y est monté au même chemin. Le hook pre-commit local est borné par `lefthook-local.yml` (non
versionné).

Options : `--no-checks`, `--no-build`, `--push` (pousse `main` sur `origin`). `abort` annule une mise à
jour en cours.

Chemins figés (jamais repris de l'amont, ils restent tels quels sur `main`) : site web, public-docs,
fastlane, .github, nix/flake, READMEs, changelogs, scripts de release/publication npm. Le fork ne publie
ni site, ni paquets npm, ni applis mobiles.

## Image et déploiement

`fork/build-image.sh` construit `shaseo:<version>`, `shaseo:<version>-<commit>` et `shaseo:latest`
(daemon + interface web, sans les CLI d'agents) en étapes bornées en mémoire, parce que machinist n'a
pas de swap :

1. `git archive HEAD` dans `/opt/stacks/.shaseo-build/src` (le commit, pas l'arbre de travail : committer
   d'abord) ;
2. la sonde .NET d'Otto, publiée dans un conteneur SDK .NET limité à 3 Go (réutilisée si inchangée) ;
3. `npm ci` et les paquets npm (`publish-release-packages.mjs --pack-only`) dans un conteneur Node limité
   à `SHASEO_BUILD_MEMORY` (6500m par défaut) ;
4. l'image finale (`fork/docker/runtime.Dockerfile`, l'étage d'exécution de `docker/base/Dockerfile`), qui
   installe ces paquets.

La stack `/opt/stacks/otto` construit ensuite `otto-with-agents` à partir de `shaseo:<tag>` et ajoute les
outils et les agents (Claude Code, Codex, OpenCode). Ses fichiers pour Shaseo sont dans `fork/stack/`
(`Dockerfile`, `compose.yaml`). Par rapport à la stack Otto 0.9 : plus de dossier `patches/` (Fable 5.2 est
dans Paseo, le quota Antigravity est le plugin du fork), `pull: false` (l'image de base n'est dans aucun
registre), arrêt plus long et verrou du daemon nettoyé au démarrage du conteneur.

Déployer une mise à jour : construire l'image (`sync-upstream.mjs` le fait), puis bouton « Mettre à jour »
de la stack `otto` dans Dockge. Pas depuis un chat Otto : recréer le conteneur coupe le chat qui l'a lancé.

### Bascule depuis Otto 0.9 (une seule fois)

1. Sauvegarder la stack : `Dockerfile` → `Dockerfile.otto-0.9`, `compose.yaml` → `compose.otto-0.9.yaml`,
   et `otto-home/.otto` (le daemon garde aussi `config.json.otto-0.9.bak` et `otto-0.9-backup/`).
2. Copier `fork/stack/Dockerfile` et `fork/stack/compose.yaml` dans `/opt/stacks/otto`.
3. Ajouter `AGY_OAUTH_CLIENT_ID` et `AGY_OAUTH_CLIENT_SECRET` au `.env` de la stack (valeurs du client
   OAuth d'agy, celles du patch `patches/antigravity-usage/antigravity.js`).
4. « Mettre à jour » dans Dockge.

Au premier démarrage, le daemon convertit `~/.otto/config.json` : ce que Paseo connaît reste dans
`config.json`, le reste d'Otto part dans `otto-config.json` (rien n'est perdu, essai fait sur une copie le
30/11/2026). Les fournisseurs OpenAI compatibles d'Otto 0.9 qui ont une liste de modèles fixe (`models`)
ou un `order` restent inactifs tant qu'ils ne sont pas recréés dans les réglages du plugin « OpenAI
Compatible API » (cas de `zen-proxy`).

Revenir en arrière : `SHASEO_TAG` sur une image précédente (`docker image ls shaseo`) dans le compose, puis
« Mettre à jour ». Pour revenir à Otto 0.9 : remettre `Dockerfile.otto-0.9` et `compose.otto-0.9.yaml`
(image `ghcr.io/draek2077/otto:0.9.35`) et restaurer le `otto-home/.otto` sauvegardé à l'étape 1 : la
conversion réécrit aussi `agents/` et `projects/` (copies d'origine dans
`otto-0.9-backup/`), Otto 0.9 ne relirait pas tout seul les fichiers convertis.

## Client Windows

Sur une machine Windows avec git, le SDK .NET 8 et les outils C++ de Visual Studio (pc-shanouhar) :

    powershell -NoProfile -ExecutionPolicy Bypass -File build-windows.ps1 -Root C:\sb -Ref main

Le script télécharge Node 24 dans `C:\sb\node24` (le Node du système n'est pas touché), clone le dépôt
dans `C:\sb\src` et dépose dans `C:\sb\out` l'installeur `Shaseo-Setup-<version>-x64.exe`, son
`.blockmap` et `latest.yml`. Ces trois fichiers vont dans la release GitHub `v<version>` : l'appli
installée y cherche ses mises à jour (pas de signature de code, Windows SmartScreen prévient au premier
lancement).

## Client Android

Sur la même machine Windows (JDK 17 et SDK Android), après `build-windows.ps1` :

    powershell -NoProfile -ExecutionPolicy Bypass -File build-android.ps1 -Root C:\sb -Ref main

Résultat : `C:\sb\out\Shaseo-<version>-arm64-v8a.apk`, signé avec la clé du fork
(`C:\sb\keys\shaseo-release.jks` et son mot de passe dans `shaseo-release.properties`, créés au premier
lancement). Toutes les mises à jour doivent être signées avec cette même clé : en garder une copie.
L'APK s'installe à côté d'Otto (paquet différent) et se met à jour en installant le suivant par-dessus.

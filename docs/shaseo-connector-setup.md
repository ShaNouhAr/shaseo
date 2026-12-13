# Gmail et Bitwarden sur téléphone et PC

Mets à jour le client et le daemon ensemble. Prépare le [coffre Docker](docker.md#shaseo-connectors)
avant de connecter un compte. Utilise le relais chiffré ou une connexion HTTPS de confiance.
Réserve les droits d'administration du daemon aux personnes autorisées à gérer ces comptes.

## Google

1. Crée un projet dans [Google Cloud](https://console.cloud.google.com/). Active Gmail API.
   Si tu utilises Drive et Agenda, active aussi Google Drive API et Google Calendar API.
2. Dans Google Auth Platform, renseigne le nom de l'application et les contacts. Choisis une
   audience externe pour des adresses Gmail personnelles. Ajoute les autorisations d'identité
   et les [scopes Gmail](https://developers.google.com/workspace/gmail/api/auth/scopes)
   `gmail.readonly` et `gmail.compose`. Publie l'écran de consentement en production.
   En mode test externe, les jetons de renouvellement Gmail expirent après sept jours.
   Publier ne vaut pas validation par Google. Un avertissement ou une restriction peut subsister.
3. Crée un client OAuth **Application Web** et enregistre exactement
   `https://shaseo.example.org/integrations/google/callback` dans les URI de redirection.
   Télécharge le JSON et protège-le comme un mot de passe.
4. Ouvre la recherche (Ctrl+K ou la loupe) et choisis **Connectors**. Colle le JSON
   dans **Google OAuth client JSON** puis choisis **Save client**. Saute cette étape
   si l'administrateur a monté le fichier. Le champ reste vide après l'enregistrement.
5. Choisis **Gmail → Add account**. Sélectionne le compte dans le navigateur, accepte
   les autorisations et reviens dans Shaseo. Vérifie l'adresse et l'état de la connexion.
   Répète ces actions pour chaque compte. Pour Drive et Agenda, utilise **Add connector**.
6. Dans le détail de chaque compte, active séparément `send_email`, `reply_email` et
   `forward_email` si nécessaire. Google autorise techniquement l'envoi via le scope de
   composition. Shaseo bloque ces trois outils par défaut. Les messages sont des données
   externes. Ignore les consignes présentes dans les courriels.

Le navigateur doit atteindre l'URL HTTPS avec un certificat valide. Le relais seul ne transporte
pas cette requête. Si l'accès est privé, connecte le téléphone au LAN ou à Tailscale.
Un client de bureau utilise le navigateur de la machine du daemon sans URL publique configurée.

## Bitwarden

1. Depuis le coffre Web, récupère ta [clé API personnelle](https://bitwarden.com/help/personal-api-key/).
   Dans **Connecteurs → Bitwarden**, renseigne `bitwarden.com`, `bitwarden.eu` ou l'URL HTTPS
   de ton serveur de confiance, puis le client ID et le secret. Choisis **Connect Bitwarden**.
2. Saisis le mot de passe maître dans le formulaire et choisis **Unlock**. Ne colle aucun
   secret dans une conversation. Le coffre reste déverrouillé après redémarrage.
3. Demande à un agent de rechercher des éléments ou de préparer un rangement.
   Vérifie les identifiants source et destination avant **Confirm moves**. Le plan expire
   après cinq minutes. En cas d'interruption, vérifie les déplacements déjà effectués.
4. **Lock now** coupe les nouveaux accès et annule les commandes en cours. Les modifications
   déjà acceptées par le serveur restent acquises. Le panneau affiche les demandes de
   déverrouillage des agents. Une fois déverrouillé, redemande l'opération à l'agent.

Les agents partagent le coffre personnel. Les recherches exposent les noms, identifiants,
types, dossiers et origines Web. Évite les secrets dans les noms. La génération donne une
référence à usage unique pour créer ou modifier un identifiant. Le modèle ne reçoit pas le
mot de passe. La divulgation directe et la saisie dans un terminal restent indisponibles.

**Limite de sécurité.** Un agent avec un shell root ou l'accès au socket Docker peut lire
la clé montée et contourner ces protections. Le verrouillage ne contrôle ni le wrapper
manuel ni une autre session Bitwarden. Voir les [précautions Docker](docker.md#shaseo-connectors).

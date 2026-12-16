# Tempo

Tempo est un gestionnaire de tâches local avec un tableau Kanban, un suivi du temps, des fiches clients et un agenda de rendez-vous.

## Démarrer en local

1. Ouvrir ce dossier dans Visual Studio Code.
2. Ouvrir le terminal intégré (**Terminal → Nouveau terminal**).
3. Lancer `node server.js` depuis le dossier du projet.
4. Ouvrir `http://127.0.0.1:8000/` dans un navigateur.

Pour arrêter le serveur, revenir au terminal et appuyer sur **Ctrl+C**. Il utilise uniquement Node.js, sans dépendance à installer, et n'est accessible que depuis l'ordinateur qui l'exécute. On peut aussi ouvrir `index.html` directement dans un navigateur. Une connexion Internet est utilisée pour charger les polices Google déclarées dans la page.

## Publier sur GitHub Pages

Le projet est une application statique : GitHub Pages peut publier directement `index.html`, `style.css` et `app.js`, sans serveur ni étape de compilation.

1. Créer un dépôt GitHub pour Tempo et y envoyer les fichiers du projet.
2. Dans le dépôt, ouvrir **Settings → Pages**.
3. Dans **Build and deployment**, choisir **Deploy from a branch**, puis la branche `main` et le dossier `/(root)`, et enregistrer.
4. Attendre la fin du déploiement. GitHub affichera l'adresse de l'application dans les paramètres Pages.

Les nouveaux `push` sur `main` mettront à jour le site publié. Le dépôt et le site GitHub Pages sont accessibles publiquement lorsque le dépôt est public : ne pas ajouter de données réelles de clients aux fichiers du projet.

## Fichiers

- `index.html` : structure des pages et fenêtres de l'application.
- `style.css` : présentation, mise en page responsive et thèmes.
- `app.js` : interactions, tâches, clients, rendez-vous et minuteurs.

## Données

Les données sont enregistrées dans le stockage local du navigateur (`localStorage`). Elles restent sur l'appareil et dans le navigateur où Tempo est utilisé. Ton amie aura donc ses propres tâches et rendez-vous ; les données ne sont pas partagées entre vous et ne sont pas sauvegardées par un `push` GitHub. Un changement d'appareil ou de navigateur nécessite une future fonction d'export/import pour transférer ses données.

Connexion Google : elle personnalise le nom d'accueil et separe les espaces locaux par compte sur un meme navigateur. Apres une premiere connexion, Tempo memorise le compte actif sur cet appareil et le retrouve a la prochaine ouverture. Le bouton de deconnexion efface ce choix. Cette connexion locale ne synchronise pas les donnees et ne protege pas les donnees locales : toute personne ayant acces au navigateur peut ouvrir le dernier compte utilise. Le client OAuth est en mode test : chaque compte autorise doit etre ajoute aux utilisateurs de test dans Google Auth Platform.
Chaque nouvel espace commence sans tâche d'exemple.

## Installer Tempo comme une application

Tempo peut être installée depuis son site GitHub Pages sur téléphone ou ordinateur. Ouvrir le site dans un navigateur compatible, puis choisir **Installer l'application** ou **Ajouter à l'écran d'accueil** dans le menu du navigateur. Sur iPhone/iPad, ouvrir le site dans Safari, toucher **Partager**, puis **Sur l'écran d'accueil**.

La première visite nécessite une connexion Internet. Une fois installée, l'interface et les fichiers de l'application peuvent s'ouvrir hors ligne, mais la connexion Google nécessite Internet. Les données restent dans le stockage local du navigateur/appareil : elles ne sont pas synchronisées ni sauvegardées en ligne.

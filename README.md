# Tempo

Tempo regroupe tableau Kanban, suivi du temps, fiches clients et agenda. Le mode local reste actif tant que les deux valeurs de `config.js` sont vides.

## Activer le back-end Supabase

1. Utiliser un projet dédié. Appliquer `supabase/migrations/202612170001_tempo.sql` dans le SQL Editor du projet. Les tables restent dans un schéma privé.
2. Dans Authentication → Providers, activer Google avec le client Web déjà utilisé dans `app.js`. Configurer le secret uniquement dans Supabase et enregistrer dans Google la redirection indiquée par Supabase. Conserver les origines JavaScript de Tempo. Désactiver les autres fournisseurs sur ce projet dédié.
3. Ajouter chaque adresse Google vérifiée dans le SQL Editor privé avec `insert into tempo_private.invites(email) values (lower('test@example.org')) on conflict do nothing;`. Remplacer l’adresse fictive. Pour révoquer l’accès aux prochains appels, retirer cette ligne. Tant que Google est en mode test, ajouter aussi les testeurs dans Google Auth Platform.
4. Renseigner `url` et `key` dans `config.js` avec l’URL HTTPS du projet et sa clé publiable `sb_publishable_…`. Ne jamais y placer une clé secrète ou service_role.
5. Avec Node 22 ou supérieur, lancer `npm ci`, puis `npm run build` et `npm test`. Publier ensemble index.html, config.js, cloud.js, app.js et service-worker.js avec les assets existants. Conserver cloud.mjs et la migration dans le dépôt. Incrémenter les versions du cache et des scripts lors des prochaines mises à jour.
6. Vérifier la connexion Google avec deux comptes invités et un compte refusé. Commencer sur l’appareil qui contient les données à reprendre. Accepter l’import puis contrôler les données sur un deuxième appareil et tester la déconnexion.

Le serveur vérifie la session à l’ouverture. Une connexion Internet est nécessaire. Chaque sauvegarde inclut les tâches, les clients, les rendez-vous, les temps, les minuteries et le logo. L’import se limite au compte Google correspondant et à un espace distant vide. Les anciennes copies locales sont conservées. Il n’y a pas de fusion automatique entre plusieurs appareils.

Le bouton Synchroniser et le retour sur la fenêtre vérifient les mises à jour. Recharger pour voir une nouvelle version. En cas de conflit, télécharger les changements locaux avant de recharger et reporter les modifications manuellement. Les brouillons non envoyés restent dans le navigateur. Les dix dernières versions sont conservées dans la base, avec un plafond de 4 Mio par version. Prévoir séparément des sauvegardes hors de la base.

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

## Données en mode local

Les données sont enregistrées dans le stockage local du navigateur (`localStorage`). Elles restent sur l'appareil et dans le navigateur où Tempo est utilisé. Ton amie aura donc ses propres tâches et rendez-vous ; les données ne sont pas partagées entre vous et ne sont pas sauvegardées par un `push` GitHub. Un changement d'appareil ou de navigateur nécessite une future fonction d'export/import pour transférer ses données.

Connexion Google : elle personnalise le nom d'accueil et separe les espaces locaux par compte sur un meme navigateur. Apres une premiere connexion, Tempo memorise le compte actif sur cet appareil et le retrouve a la prochaine ouverture. Le bouton de deconnexion efface ce choix. Cette connexion locale ne synchronise pas les donnees et ne protege pas les donnees locales : toute personne ayant acces au navigateur peut ouvrir le dernier compte utilise. Le client OAuth est en mode test : chaque compte autorise doit etre ajoute aux utilisateurs de test dans Google Auth Platform.
Chaque nouvel espace commence sans tâche d'exemple.

## Installer Tempo comme une application

Tempo peut être installée depuis son site GitHub Pages sur téléphone ou ordinateur. Ouvrir le site dans un navigateur compatible, puis choisir **Installer l'application** ou **Ajouter à l'écran d'accueil** dans le menu du navigateur. Sur iPhone/iPad, ouvrir le site dans Safari, toucher **Partager**, puis **Sur l'écran d'accueil**.

La première visite nécessite une connexion Internet. Le cache permet de charger l’interface hors ligne. En mode connecté, l’accès à l’espace personnel nécessite une connexion au serveur.

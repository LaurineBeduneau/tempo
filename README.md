# Tempo

Tempo regroupe tableau Kanban, suivi du temps, fiches clients et agenda. Les données sont synchronisées par Supabase lorsque `config.js` contient l'URL et la clé publiable du projet. Si ces valeurs sont vides, Tempo utilise le stockage local du navigateur.

## Activer le back-end Supabase

Le projet Supabase de production est `hheuinevpahucwgekwjh` (Paris). Les migrations du dossier `supabase/migrations` sont appliquées avec `npx supabase db push --remote` après `npx supabase link hheuinevpahucwgekwjh`. Les tables restent dans un schéma privé. Quatre adresses sont déjà autorisées dans la base. Les migrations `202612170002_invites.sql` et `202612170003_more_invites.sql` ne contiennent que des marqueurs d'historique pour éviter de publier ces adresses.

1. Google est activé dans Supabase avec le client Web de Tempo. Son secret reste dans `.env.local` à la racine du projet sous la forme `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_SECRET=...`. Ce fichier est ignoré par Git. Ne jamais placer le secret dans `config.js`.
2. Pour modifier la configuration Auth, charger la variable depuis `.env.local`, puis appliquer `npx supabase config push`. Le client Web doit conserver l'origine JavaScript `https://laurinebeduneau.github.io`. Pour une connexion par redirection OAuth, ajouter aussi l'URL de rappel affichée par Supabase dans Google Auth Platform.
3. Ajouter les futures adresses Google vérifiées directement dans la base privée avec `insert into tempo_private.invites(email) values (lower('test@example.org')) on conflict do nothing;`. Ne pas enregistrer d'adresses personnelles dans les migrations GitHub. Tant que Google est en mode test, ajouter également ces personnes parmi les testeurs Google.
4. `config.js` contient l’URL `https://hheuinevpahucwgekwjh.supabase.co` et la clé publiable `sb_publishable_…`. Ne jamais y placer une clé secrète ou `service_role`.
5. Avec Node 22 ou supérieur, lancer `npm ci`, `npm run build` et `npm test`. Publier ensemble `index.html`, `config.js`, `cloud.js`, `app.js` et `service-worker.js` avec les autres ressources. Incrémenter les versions du cache et des scripts lors des mises à jour.
6. Vérifier la connexion Google avec un compte invité et un compte refusé. Commencer sur l’appareil qui contient les données à reprendre. Accepter l’import, puis contrôler les données sur un deuxième appareil et tester la déconnexion.

Le serveur vérifie la session à l’ouverture. Une connexion Internet est nécessaire. Chaque sauvegarde inclut les tâches, les clients, les rendez-vous, les temps, les minuteries et le logo. L’import se limite au compte Google correspondant et à un espace distant vide. Les anciennes copies locales sont conservées. Il n’y a pas de fusion automatique entre plusieurs appareils.

Tempo vérifie les mises à jour toutes les dix secondes quand la page est visible, au retour dans l’application et à la reconnexion. L’affichage se met à jour automatiquement après la fermeture des fenêtres de saisie ou la fin du déplacement d’une carte. En cas de conflit, télécharger les changements locaux avant de recharger et reporter les modifications manuellement. Les brouillons non envoyés restent dans le navigateur. Les dix dernières versions sont conservées dans la base, avec un plafond de 4 Mio par version. Prévoir séparément des sauvegardes hors de la base.

## Démarrer en local

1. Ouvrir ce dossier dans Visual Studio Code.
2. Ouvrir le terminal intégré (**Terminal → Nouveau terminal**).
3. Lancer `node server.js` depuis le dossier du projet.
4. Ouvrir `http://127.0.0.1:8000/` dans un navigateur.

Pour arrêter le serveur, revenir au terminal et appuyer sur **Ctrl+C**. Il utilise uniquement Node.js, sans dépendance à installer, et n'est accessible que depuis l'ordinateur qui l'exécute. On peut aussi ouvrir `index.html` directement dans un navigateur. Une connexion Internet est utilisée pour charger les polices Google déclarées dans la page.

## Publier sur GitHub Pages

Le site reste une application statique publiée par GitHub Pages. `cloud.js` est généré par `npm run build` ; Supabase héberge la base et la connexion.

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

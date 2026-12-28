# Minary Tracker

Journal personnel de parties League of Legends, en français. Le premier lancement crée un profil vide. « Voir la démo » ouvre un jeu de données fictif en mémoire. Quitter la démo ou recharger la page abandonne ses modifications.

## Démarrage

Utiliser Node.js 24 LTS et npm. Depuis la racine du dépôt, lancer les commandes suivantes.

```sh
npm ci
npm run build
npm start
```

Ouvrir [http://127.0.0.1:3000](http://127.0.0.1:3000). Aucune clé n’est nécessaire pour le suivi manuel. En développement, `npm run dev` démarre Vite avec la même API. Le cache hors ligne est réservé à la version compilée.

**Garder la même adresse pour retrouver les données.** Les profils sont enregistrés dans le navigateur, par origine (protocole, domaine et port). Vite et le serveur de production local utilisent normalement deux ports distincts. Pour déplacer un profil, utiliser l’export puis l’import JSON dans Paramètres.

## Activer la synchronisation Riot avec Google

Le journal local fonctionne sans compte. La connexion Google autorise les requêtes Riot et donne accès à la synchronisation facultative du journal. La déconnexion conserve les profils, les LP, les notes et les captures dans le navigateur. Les autres personnes qui ont accès à ce profil de navigateur peuvent donc consulter le journal.

### Configurer Firebase Authentication

1. Dans la [console Firebase](https://console.firebase.google.com/), créer ou choisir le projet puis enregistrer une application Web. Dans **Authentication → Sign-in method**, activer **Google** et choisir l’adresse d’assistance.
2. Dans **Authentication → Settings → Authorized domains**, autoriser le domaine utilisé, par exemple `minary-leaguetracker-test.vercel.app`. Pour un essai local, ajouter `localhost` et ouvrir le site sur ce nom d’hôte. Autoriser les fenêtres de connexion.
3. Copier `.env.example` dans `.env` pour le test local. Renseigner seulement `FIREBASE_PROJECT_ID` et `FIREBASE_WEB_API_KEY` depuis la configuration Web. Lancer `npm run dev`, ouvrir **Paramètres → Accès Google**, puis choisir son compte. Tant que l’UID ou la clé Riot manque, le serveur bloque les requêtes Riot. La première connexion suffit pour créer l’utilisateur Firebase.
4. Dans **Authentication → Users**, vérifier l’adresse de son propre compte Google puis copier son **UID Firebase**. Aucun utilisateur n’est autorisé automatiquement. Ne jamais choisir un compte simplement parce qu’il est le premier inscrit.

### Variables Vercel

Dans **Settings → Environment Variables** du projet Vercel, cibler l’environnement voulu. Garder la clé Riot existante côté serveur. Les quatre noms sont sans préfixe `VITE_`.

| Variable | Valeur | Visibilité |
| --- | --- | --- |
| `RIOT_API_KEY` | Clé du [portail Riot](https://developer.riotgames.com/), à renouveler si elle expire | Serveur uniquement |
| `FIREBASE_ALLOWED_UID` | Un seul UID Firebase exact, sans espaces ni liste | Serveur uniquement |
| `FIREBASE_PROJECT_ID` | `projectId` de la configuration Web Firebase | Public |
| `FIREBASE_WEB_API_KEY` | `apiKey` de l’application Web Firebase | Public |

La clé Web Firebase identifie le projet. Limiter son usage aux API nécessaires à Firebase Authentication (Identity Toolkit, Token Service et Cloud Firestore si la synchronisation du journal est utilisée). Configurer les domaines autorisés dans Firebase Authentication. Le site Vercel utilise la politique `no-referrer`. Un filtrage supplémentaire de la clé Web par référent HTTP risque donc de bloquer la connexion. Aucune clé privée de compte de service n’est nécessaire. Ne jamais publier `.env`, copier un secret dans le navigateur ou activer `FIREBASE_AUTH_EMULATOR_HOST` sur Vercel. La présence de cette dernière variable bloque les routes Riot.

Après validation du déploiement, vérifier la connexion du propriétaire, une synchronisation, une fiche de match, la déconnexion et le refus d’un deuxième compte. Conserver l’ancienne variable `SYNC_PASSWORD` pour la version précédente jusqu’à validation de la bascule. Cette version l’ignore et efface uniquement le code obsolète de l’onglet. Une fois la bascule validée, retirer cette variable et protéger ou désactiver les anciens déploiements encore accessibles.

### Utilisation et contrôles

- **Lier mon compte Riot** permet de saisir le nom et le tag séparément, la plateforme (EUW1 pour l’Europe de l’Ouest), la file et la période. **Synchroniser** propose la connexion Google si nécessaire. Pour un autre compte Riot, créer un autre profil. Pour une autre file, changer la file sur le tableau de bord.
- La synchronisation à l’ouverture est facultative. Elle attend la restauration et la validation de la session Google. **Paramètres → Accès Google → Se déconnecter** termine la session Firebase du navigateur. Les jetons déjà émis restent valides jusqu’à leur expiration habituelle (environ une heure). Pour couper l’accès serveur, retirer l’UID autorisé et appliquer la nouvelle configuration à tous les déploiements accessibles.
- `GET /api/status` expose seulement l’état de configuration et les paramètres Web publics. `POST /api/status` vérifie la session sans contacter Riot. `POST /api/sync` et `POST /api/detail` exigent chaque fois un jeton Firebase dans l’en-tête Authorization. Firebase Admin vérifie la signature, le projet, l’émetteur et la validité du jeton. Le serveur compare le fournisseur Google et l’UID avant tout appel Riot, même pour les réponses en cache.
- Les réponses **401** indiquent une session absente ou invalide, **403** un compte non autorisé, **503** une configuration incomplète. Le client renouvelle le jeton une seule fois après un 401. Une clé refusée par Riot produit une erreur **502** distincte.

## Synchroniser le journal entre appareils

1. Dans le projet Firebase utilisé par le site, créer la base **Cloud Firestore** par défaut en mode production. Si le projet possède déjà des règles, conserver les règles des autres collections.
2. Préparer les règles de `firestore.rules` en remplaçant le texte `REMPLACER_PAR_TON_UID_FIREBASE` par l’UID déjà configuré dans Vercel. Publier ces règles dans la console Firestore. Seul cet utilisateur Google peut lire ou écrire son journal. Le code de remplacement appartient à la configuration Firebase du propriétaire.
3. Après la mise en ligne de cette version, ouvrir le site sur l’appareil qui possède le journal le plus complet. Se connecter et cliquer sur **Paramètres → Journal Firebase → Synchroniser le journal**. Les profils, parties, réglages, notes, LP et captures intégrées au journal sont inclus. La limite actuelle est de 6,4 Mo par journal sérialisé.
4. Sur un nouvel appareil, se connecter au même compte Google. Un profil vierge récupère automatiquement le journal. Tant que l’appareil est connecté, visible et en ligne, le journal est vérifié toutes les 15 secondes environ. Les changements hors ligne restent dans IndexedDB et sont envoyés au retour de la connexion. La déconnexion conserve la copie locale. Le cache des chronologies et des fiches de match reste propre à chaque appareil.
5. Si tu as déjà créé des profils sur les deux appareils avant leur première synchronisation commune, ouvre **Paramètres → Journal Firebase → Réunir les profils**. Cette action rassemble les profils distincts et garde une seule copie des profils identiques portant le même identifiant. Les autres appareils récupèrent le résultat au prochain contrôle. Après une synchronisation commune, les changements sur des profils différents sont combinés automatiquement.
6. Si un même profil a reçu des modifications incompatibles, les deux journaux restent séparés. Exporte chaque version avant de choisir une copie complète. Le remplacement de la copie locale conserve une sauvegarde dans IndexedDB, accessible avec **Exporter la copie locale précédente**.

Pour tester les règles avec des identités fictives, copier les règles dans un dossier de test, remplacer le marqueur d’UID par `journal-owner` et configurer les émulateurs Auth et Firestore sur `127.0.0.1:9099` et `127.0.0.1:8080`. Lancer `node tests/journal-emulator.mjs` via `firebase emulators:exec --project demo-minary --only auth,firestore` avec cette configuration.

## Saisie rapide

- **N** ouvre la saisie manuelle. Renseigner le champion, le résultat et les champs utiles. Le rôle précédent de la file est proposé. Une case vide signifie « inconnu ». Une valeur de zéro est conservée.
- Coller par exemple `Jinx · Victoire · 12/0/8 · 32:14 · 241 CS · +22 LP`. Vérifier l’aperçu puis appliquer. Pour une capture, utiliser Ctrl + V, glisser-déposer ou le sélecteur de fichiers, puis **Lire la capture**. L’OCR Tesseract.js tourne dans le navigateur. Les fichiers du moteur et du modèle anglais sont servis par le site à la demande. Le texte peut être corrigé avant validation. Isoler la ligne du joueur en cas de KDA multiples. Les portraits ou icônes seuls ne permettent pas d’identifier un champion.
- Après import, **Débriefer** ouvre une fiche préremplie. Choisir une note personnelle et, si souhaité, des tags puis enregistrer. Hors d’un champ de texte, les touches 1 à 9 donnent la note correspondante et 0 donne 10. Ctrl + Entrée valide. « Débriefer plus tard » garde la partie dans la liste à revoir. Les tags personnalisés sont disponibles dans les paramètres et le formulaire.
- Dans Historique, déplier une partie pour en modifier les statistiques, corriger la botlane ou la position, agrandir une capture ou supprimer la partie. Une partie Riot supprimée est ignorée aux synchronisations suivantes du même profil.

## Données, calculs et limites

- La base IndexedDB `minary-tracker` utilise le magasin `journal` et un schéma versionné. La base historique `mlt_db`, son magasin `state` et la clé `mlt_v4` restent intacts. Aucune reprise automatique. L’ancien fichier autonome reste récupérable dans Git au commit `cce1da5`.
- Paramètres accepte les exports JSON de cette version et les exports multi-profils de l’ancien site v4. L’import ajoute des copies avec la synchronisation automatique désactivée. Les anciens rangs, ajustements, captures encodées, contres et liens HTTP(S) sont repris. Les anciens avatars et bannières distants sont remplacés par le visuel local. Le champ historique Ranking est une place de 1 à 10, distincte de la nouvelle note. Les valeurs déjà perdues par l’ancien formulaire ne sont pas reconstituées.
- Avant un import ou une suppression de profil, une sauvegarde de la base courante est conservée dans la même transaction. « Restaurer la sauvegarde locale » permute les deux états. Une écriture concurrente depuis un autre onglet impose un rechargement. Exporter régulièrement, particulièrement avant de vider les données du navigateur. Les images, limitées à 8 Mo chacune, consomment le quota local. Le JSON contient les captures et commentaires en clair. Il n’existe pas de copie distante automatique.
- Solo/Duo, Flex, Draft, partie rapide, ARAM classique et Clash sont séparés. Les analyses de la page active utilisent les filtres choisis. Le rang, la courbe de LP et les objectifs concernent la file entière. La période de la courbe filtre ses points. Le calendrier affiche les 126 derniers jours de la file.
- Match-V5 ne donne pas les variations individuelles de LP. Les relevés horodatés de League-V4 font foi. Une estimation marquée ≈ demande deux relevés Riot séparés de moins de 24 h, un historique compatible avec une seule partie, des compteurs cohérents, un signe concordant et une variation de 1 à 60 LP. Même ainsi, une pénalité ou un délai de mise à jour peut fausser l’estimation. Les écarts entre relevés sont affichés dans Progression et ne sont jamais répartis arbitrairement. On peut enregistrer un rang de départ, un relevé de correction ou un ajustement signé. Les projections locales n’anticipent pas les seuils Grandmaster et Challenger. Les trois rangs Master+ partagent la même échelle de LP.
- Dans Paramètres, modifier la période de recherche permet de reprendre les anciens matchs. Le bouton « Rechercher les anciennes parties » réinitialise uniquement le curseur d’import de la file active, même à période inchangée. Cliquer ensuite sur Synchroniser. Les parties, notes et identifiants ignorés sont conservés.
- L’import initial traite jusqu’à 999 identifiants sur la période choisie, par lots de huit détails. Les synchronisations suivantes reprennent depuis le dernier succès avec deux jours de chevauchement. Si une partie manuelle se trouve à moins de 90 minutes, un rapprochement explicite permet de garder le débrief et les LP saisis. En cas d’interruption, relancer la synchronisation. Les lots déjà écrits sont dédupliqués par profil et matchId.
- Les remakes sont détectés par l’indicateur de reddition précoce et une durée inférieure à cinq minutes. Corriger le résultat en cas d’ambiguïté. Ils sont exclus du winrate, du KDA et des séries. Le KDA agrégé divise les kills et assists cumulés par le nombre de morts, avec un dénominateur minimal de 1. Les CS/min utilisent les sbires et monstres neutres. Les dégâts sont exprimés en milliers. Les matchups et partenaires sont déduits de teamPosition et peuvent être corrigés.
- Les heures sont locales. Une pause supérieure à 60 minutes sépare deux sessions. Les recommandations comparatives demandent au moins 10 observations par groupe. La corrélation entre note et victoire est un coefficient de Pearson sur résultat binaire. Les observations ne démontrent aucune causalité.
- Une première visite en ligne en HTTPS ou sur localhost permet au service worker de conserver l’interface et les polices. La consultation, les statistiques et la saisie manuelle fonctionnent ensuite sans réseau. Une connexion est nécessaire pour synchroniser, charger les ressources Data Dragon absentes du cache et lancer l’OCR pour la première fois. Après une mise à jour, enregistrer les saisies en cours puis recharger la page. Les onglets ouverts ne sont pas rechargés automatiquement.

## Déploiement sur Vercel (version de test indépendante)

Le projet utilise Vite pour le site statique et les fonctions Node de Vercel dans `api/status.mjs`, `api/sync.mjs` et `api/detail.mjs`. Le serveur local n’est pas requis. Le build actualise le module serveur ESM compilé `server/vercel-app.mjs` depuis `server/app.ts`. Importer le code source dans un projet Vercel dédié (framework Vite, Node 24, `npm ci`, `npm run build`, sortie `dist`). Ne pas publier `.env` ni `node_modules`.

Configurer les variables indiquées plus haut avant le déploiement autorisé. Les limites en mémoire sont propres à chaque instance Vercel. Le service respecte Retry-After. Conserver la même origine pour retrouver le journal dans le navigateur et exporter une sauvegarde avant tout changement de domaine.

## Déploiement

**Pour la synchronisation Riot**, utiliser un hébergement Node avec une seule instance pour cet usage personnel. Installer les dépendances, exécuter `npm run build` puis `npm start`. Injecter les secrets sur le serveur. Le serveur écoute sur `127.0.0.1:3000` par défaut. Définir `HOST=0.0.0.0` si la plateforme l’exige, et `PORT` selon son routage. Servir l’interface et `api/` sur la même origine derrière HTTPS. Pour un sous-chemin comme `/LeagueTracker/`, conserver la barre finale et enlever ce préfixe au niveau du proxy avant de transmettre toutes les requêtes à Node.

Le serveur ne publie que `dist/` et ses routes. Ne pas servir la racine du dépôt. Ne pas journaliser Authorization ou X-Riot-Token. Les appels Riot utilisent des hôtes prédéfinis, un cache en mémoire, une limite de demandes et une seule synchronisation simultanée. Le client observe Retry-After avec au maximum trois reprises automatiques pour les pauses de 125 secondes ou moins. La vérification Firebase limite l’accès au propriétaire. Pour un service public multi-utilisateur, prévoir une authentification individuelle, des limites partagées et les autorisations Riot adaptées.

**Pour un hébergement statique**, publier uniquement le contenu de `dist/` après compilation. Dans GitHub Pages choisir GitHub Actions comme source puis lancer manuellement « Publier le site statique sur GitHub Pages » depuis Actions, après intégration du workflow à la branche par défaut. Ne pas publier directement l’index source. GitHub Pages seul ne peut pas exécuter le serveur Riot. Aucune clé ne doit être placée dans le build ou dans ce workflow.

## Développement et tests

- `src/model.ts`, `storage.ts`, `ranks.ts` et `stats.ts` portent les schémas, le stockage et les calculs.
- `src/main.tsx` gère les profils, les filtres et la navigation. Les vues React sont regroupées par usage. Recharts, Lucide et les polices locales composent l’interface.
- `server/riot.ts` interroge Account-V1, Match-V5 et League-V4. `server/app.ts` valide les requêtes et protège le service. Le client utilise aussi [Data Dragon](https://developer.riotgames.com/docs/lol#data-dragon) pour les noms et illustrations. Voir le [catalogue Riot](https://developer.riotgames.com/apis) et le [routage régional](https://developer.riotgames.com/docs/lol#routing-values).

```sh
npm test
npm run build
# Si Chromium est absent, installer celui de Playwright
npx playwright install chromium
npm run test:e2e
```

Playwright démarre son serveur sur le port 4189, utilise Chromium système s’il est disponible ou accepte `CHROMIUM_PATH`. Les tests emploient des réponses Riot simulées. Le test OCR utilise une image synthétique générée dans le navigateur. Aucune clé réelle n’est requise.

Les tests serveur vérifient les jetons signés localement avec Firebase Admin et un certificat de test. Pour tester séparément la connexion avec les SDK Web et Admin, la restauration de session, la déconnexion et le refus d’un autre UID, lancer depuis la racine du dépôt avec Chromium installé.

```sh
npx --yes firebase-tools@16.0.1 emulators:exec --only auth --project demo-minary --config tests/firebase.json "node tests/firebase-emulator.mjs"
```

Le test utilise l’émulateur officiel en boucle locale et des identités fictives. Il simule la sélection du compte Google. La fenêtre Google réelle, les domaines autorisés et la configuration du propriétaire restent à vérifier avec le projet Firebase réel.

Minary Tracker isn’t endorsed by Riot Games and doesn’t reflect the views or opinions of Riot Games or anyone officially involved in producing or managing League of Legends. League of Legends and Riot Games are trademarks or registered trademarks of Riot Games, Inc.

## Historique et fiche du match

- Déplier une ligne affiche les deux côtés du duel, les coéquipiers de botlane, les statistiques et les équipements. Survoler les icônes pour lire leur nom. Les images publiques Data Dragon déjà chargées sous le contrôle du service worker sont mises en cache. En cas d’image indisponible, les portraits passent aux initiales et les objets, sorts et runes à des pictogrammes.
- Le graphique oppose le joueur suivi à gauche (turquoise) à son adversaire direct à droite (corail). La première ligne compare les ratios KDA des équipes et donne leurs totaux d’éliminations, de morts et d’assistances. La KP se lit sur 100 %. Les autres barres sont proportionnelles à la plus grande valeur de chaque ligne. Un tiret indique une valeur inconnue. Les fragments de statistiques sont conservés sans apparaître parmi les runes. La synthèse garde la note et la place.
- **Fiche du match** présente les joueurs de chaque équipe par rôle, côte à côte dès que la zone de comparaison dispose de 680 px. Le mode **Classement** trie les dix joueurs par score. Les nouvelles synchronisations conservent les compositions sans Riot ID des tiers. Pour un ancien match Riot sans composition, se connecter avec le compte Google autorisé puis ouvrir sa fiche. Les données de cette fiche sont conservées dans un cache local indépendant du journal pendant 30 jours. La chronologie se charge sur demande.
- **Note Minary et place** se calculent localement dès que les deux équipes de cinq et le joueur suivi sont identifiés, hors remakes. La note sur 10 utilise le KDA (30 %), la participation aux éliminations (25 %), les dégâts (20 %), l’or (10 %), les CS (5 %) et la vision (10 %). Le meilleur score de l’équipe gagnante reçoit MVP et celui de l’équipe perdante ACE. La note Minary est une estimation indépendante de Riot.
- La **note personnelle** reste celle du débrief. Une place saisie à la main est affichée séparément et reste prioritaire pour la place moyenne et les Top 2. Aucun LP historique n’est déduit du score. Les données historiques de tilt sont préservées pour la compatibilité des sauvegardes.

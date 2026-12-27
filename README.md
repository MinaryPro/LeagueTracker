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

## Activer Riot

1. Obtenir une clé auprès du [portail Riot Games](https://developer.riotgames.com/). Pour un usage durable, enregistrer le produit et choisir la clé adaptée aux [conditions Riot](https://developer.riotgames.com/docs/portal). Une clé de développement est temporaire.
2. Copier `.env.example` dans `.env` à la racine. Renseigner `RIOT_API_KEY` et définir un `SYNC_PASSWORD` indépendant, aléatoire et privé. Utiliser par exemple 32 caractères alphanumériques, au minimum 12 caractères ASCII imprimables sans espace. Ne jamais utiliser un préfixe `VITE_` pour ces secrets. Ne pas publier le fichier.
3. Redémarrer le serveur. Dans le site, choisir **Lier mon compte Riot**, saisir le nom et le tag séparément, choisir la plateforme, la file et la période du premier import, puis confirmer. Pour le serveur européen de l’Ouest, sélectionner EUW1.
4. Dans la fenêtre d’accès, saisir **uniquement le code SYNC_PASSWORD**. La clé Riot reste sur le serveur. Le code est conservé dans le sessionStorage de l’onglet. Paramètres permet de l’oublier. L’option de synchronisation à l’ouverture est active si le code est disponible, par exemple après actualisation de cet onglet.
5. Pour suivre un autre compte, créer un profil distinct. Pour suivre une autre file du même compte, changer la file sur le tableau de bord puis synchroniser.

Si le serveur est absent, le site statique continue de fonctionner en mode manuel. Si Riot refuse une clé expirée, la remplacer côté serveur puis redémarrer Node. Le point d’accès `GET ./api/status` indique si la configuration locale est complète, sans authentifier la clé auprès de Riot.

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

Le site manuel fonctionne immédiatement. Pour activer Riot, ajouter `RIOT_API_KEY` et `SYNC_PASSWORD` comme variables secrètes du projet, sur l’environnement déployé, puis redéployer. Le code de synchronisation doit être indépendant, fort et privé ; ne jamais placer la clé Riot dans l’interface. Les limites en mémoire sont propres à chaque instance Vercel, pas une limite distribuée ; conserver cet usage privé et respecter les quotas Riot (le service respecte aussi Retry-After). Tester les routes et les fonctionnalités sur le déploiement avant de remplacer un site existant. Les données restent dans le navigateur, par domaine ; exporter avant toute migration.

## Déploiement

**Pour la synchronisation Riot**, utiliser un hébergement Node avec une seule instance pour cet usage personnel. Installer les dépendances, exécuter `npm run build` puis `npm start`. Injecter les secrets sur le serveur. Le serveur écoute sur `127.0.0.1:3000` par défaut. Définir `HOST=0.0.0.0` si la plateforme l’exige, et `PORT` selon son routage. Servir l’interface et `api/` sur la même origine derrière HTTPS. Pour un sous-chemin comme `/LeagueTracker/`, conserver la barre finale et enlever ce préfixe au niveau du proxy avant de transmettre toutes les requêtes à Node.

Le serveur ne publie que `dist/` et ses routes. Ne pas servir la racine du dépôt. Ne pas journaliser Authorization ou X-Riot-Token. Les appels Riot utilisent des hôtes prédéfinis, un cache en mémoire, une limite de demandes et une seule synchronisation simultanée. Le client observe Retry-After avec au maximum trois reprises automatiques pour les pauses de 125 secondes ou moins. Le code d’accès protège l’usage du quota personnel. Pour un service public multi-utilisateur, prévoir une authentification individuelle, des limites partagées et les autorisations Riot adaptées.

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

Minary Tracker isn’t endorsed by Riot Games and doesn’t reflect the views or opinions of Riot Games or anyone officially involved in producing or managing League of Legends. League of Legends and Riot Games are trademarks or registered trademarks of Riot Games, Inc.

## Historique et fiche du match

- Déplier une ligne affiche les deux côtés du duel, les coéquipiers de botlane, les statistiques et les équipements. Survoler les icônes pour lire leur nom. Les images publiques Data Dragon déjà chargées sous le contrôle du service worker sont mises en cache. En cas d’image indisponible, les portraits passent aux initiales et les objets, sorts et runes à des pictogrammes.
- Le graphique oppose le joueur suivi à gauche (turquoise) à son adversaire direct à droite (corail). La première ligne compare les ratios KDA des équipes et donne leurs totaux d’éliminations, de morts et d’assistances. La KP se lit sur 100 %. Les autres barres sont proportionnelles à la plus grande valeur de chaque ligne. Un tiret indique une valeur inconnue. Les fragments de statistiques sont conservés sans apparaître parmi les runes. La synthèse garde la note et la place.
- **Fiche du match** présente les joueurs de chaque équipe par rôle, côte à côte dès que la zone de comparaison dispose de 680 px. Le mode **Classement** trie les dix joueurs par score. Les nouvelles synchronisations conservent les compositions sans Riot ID des tiers. Pour un ancien match Riot sans composition, ouvrir sa fiche avec le code de synchronisation. Les données de cette fiche sont conservées dans un cache local indépendant du journal pendant 30 jours. La chronologie se charge sur demande.
- **Note Minary et place** se calculent localement dès que les deux équipes de cinq et le joueur suivi sont identifiés, hors remakes. La note sur 10 utilise le KDA (30 %), la participation aux éliminations (25 %), les dégâts (20 %), l’or (10 %), les CS (5 %) et la vision (10 %). Le meilleur score de l’équipe gagnante reçoit MVP et celui de l’équipe perdante ACE. La note Minary est une estimation indépendante de Riot.
- La **note personnelle** reste celle du débrief. Une place saisie à la main est affichée séparément et reste prioritaire pour la place moyenne et les Top 2. Aucun LP historique n’est déduit du score. Les données historiques de tilt sont préservées pour la compatibilité des sauvegardes.

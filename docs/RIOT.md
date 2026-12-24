# Connecteur personnel Minary · Vercel

Facultatif. La saisie locale et les imports de fichiers ne nécessitent aucune clé.
Le connecteur ne consulte que les dernières parties classées terminées du compte configuré, pas le client du jeu ni une partie en cours.

Dans les **variables d’environnement du projet Vercel** (pas dans le dépôt, ni dans le HTML), configurer :

| Variable | Valeur |
| --- | --- |
| RIOT_API_KEY | Clé serveur délivrée pour le projet par Riot |
| RIOT_ID | Riot ID exact du seul compte autorisé, par exemple Nom#TAG |
| RIOT_REGION | euw, eune, na, br, kr, jp ou oce |
| MINARY_SYNC_TOKEN | Code d’accès *distinct* de la clé Riot, généré par un gestionnaire de mots de passe, 32 à 512 caractères ASCII sans espace en bordure |

Appliquer les variables uniquement aux environnements souhaités. Après avoir réglé ces valeurs, redéployer soi-même. **Pas de synchronisation réelle avant configuration.** Dans le site HTTPS, saisir le code personnel de synchronisation, jamais la clé Riot. Ne rien enregistrer de sensible dans les sauvegardes. Une clé de développement Riot expire toutes les 24 h. Pour usage personnel durable, demander une clé personnelle. Un produit destiné au public doit utiliser une clé appropriée à l’usage et suivre les conditions d’enregistrement de Riot. Le propriétaire garde le contrôle de toute publication.

Contrat : POST /api/matches même origine, Authorization: Bearer <code personnel>, Content-Type: application/json, corps { "riotId":"Nom#TAG", "region":"euw" }. Dix parties classées au maximum, sans enregistrement automatique. Une autre identité ou région est refusée avant appel à Riot. Réponse 200 : { "matches":[...], "puuid":"self", "skipped":0 }. Les matchs minimisés gardent le format nécessaire aux statistiques et au matchup. Le propriétaire a pour identifiant "self" dans la réponse, les autres joueurs n’ont ni noms ni identifiants. Les champs non calculables comme les LP sont confirmés par la personne.

Si le code est faux : 401. Si la configuration est absente ou la clé Riot expirée : 503. Si le joueur configuré ne correspond pas : 403. Si Riot limite les requêtes : 429 avec Retry-After. Cache mémoire courte durée des listes, coalescence des requêtes identiques et cache des détails terminés. Ces caches sont propres à chaque instance Vercel et ne sont **pas** une limitation globale distribuée. Pour un déploiement partagé ajouter une authentification multi-utilisateur, une limitation distribuée et des limites de plateforme ; ne pas partager le code personnel. Le site et les fonctions doivent avoir la même origine HTTPS. Ne pas configurer de CORS permissif.

Tests sans clé ni réseau : node --test tests/riot-api.test.mjs (Node 22+). Les clés, les appels de l’utilisateur, un déploiement Vercel réel et les performances réelles ne sont pas couverts par ces tests de contrat.

Documentation : https://developer.riotgames.com/docs/portal · https://developer.riotgames.com/docs/lol · https://developer.riotgames.com/apis/#match-v5 · https://vercel.com/docs/functions/runtimes/node-js

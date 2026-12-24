# Minary Tracker 3.0
Tableau de bord personnel post-partie League of Legends. La saisie et le suivi fonctionnent sans clé ni serveur ; la récupération officielle est facultative.
## Tester sans toucher à l'historique
1. Dans la version actuelle : bouton **Sauvegarder**, conserver le JSON sur l'appareil.
2. Ouvrir la V3 via un serveur local ou une prévisualisation séparée. Le fichier index.html doit rester à côté de styles-v3.css.
3. Cliquer **Restaurer** et sélectionner le JSON si l'origine (adresse du site) change. L'historique V1/V2 conserve son IndexedDB (mlt_db, mlt_v4) et son format. Ne jamais effacer les données du navigateur avant vérification.
4. En cas d'import, la dernière copie enregistrée avant restauration est exportable dans le menu des profils. Un import invalide est refusé.
## Saisie rapide
- KDA et KDA équipe en une ligne, champions récents et LP habituels.
- Date et stats issues de Match-V5 (import JSON ou via le connecteur, une prévisualisation à confirmer).
- LP exacts et notes personnelles à confirmer. Aucune valeur LP n'est estimée. Importer les matchs dans l'ordre chronologique.
- Les simples modifications de notes/statistiques préservent les rangs enregistrés. Pour corriger des LP historiques, le tracker ne réécrit plus aveuglément toute la courbe : les modifications de LP sont limitées à la dernière partie lorsqu'elle est cohérente avec le rang courant, sans ajustement ultérieur.
## Connexion Riot officielle (facultative)
Voir [configuration Vercel](docs/RIOT.md). Aucune clé ou code utilisateur ne doit apparaître dans GitHub, les sauvegardes ni le HTML.
Le site statique peut être servi seul ; le connecteur HTTPS n'est opérationnel qu'après activation sur un serveur compatible. Alternative hors hébergement : `python3 tools/connecteur_riot.py` (Windows : `py -3 tools/connecteur_riot.py`), clé saisie localement dans le terminal, puis ouvrir le tracker à http://127.0.0.1:8765 et restaurer le JSON. Aucun mot de passe Riot n'est demandé. Le code est prévu pour un compte personnel autorisé. Les tests sont synthétiques, sans contact avec Riot réel.
## Tests
Node 22+ : `node --test tests/riot-api.test.mjs tests/integrity.test.cjs`.
Les tests Chromium avec données fictives couvrent l'ajout, l'import, la restauration et l'affichage à 390 px : `python tests/browser_synthetic.py` (Python Playwright + Chromium, voir en-tête du fichier). Pas de test Safari natif.

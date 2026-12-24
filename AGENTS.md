# Consignes de développement

## Mission et périmètre

Développer une application locale en français pour saisir les statistiques et suivre la tactique d’une équipe de volleyball en salle à six joueurs, en temps réel pendant des matchs officiels.

Avancer par étapes selon la demande. L’initialisation couvre uniquement la structure, la documentation, le serveur statique, une page de vérification et les tests techniques.

## Objectifs à terme

- Afficher un terrain SVG interactif avec les numéros et les rôles des joueurs.
- Gérer automatiquement le score, le service et les rotations.
- Prendre en charge le système 5-1 avec un passeur, un pointu, deux centraux, deux réceptionneurs-attaquants et un libéro facultatif.
- Afficher les configurations de réception, d’attaque et de défense.
- Adapter la défense à l’attaque adverse au poste 4, au poste 2, au centre ou en PIPE.
- Enregistrer dans l’ordre chaque action de chaque échange.
- Calculer les statistiques individuelles et collectives.
- Exporter les données en JSON et en CSV.

## Contraintes techniques

- Utiliser HTML5, CSS3 et JavaScript natif en modules ES6. Utiliser SVG pour le terrain.
- Conserver une interface en français. Écrire le code en anglais, notamment les noms de variables, de fonctions et de types.
- Garantir le fonctionnement local hors connexion. Aucun framework frontend, CDN, service cloud ou backend applicatif. Le serveur HTTP local sert uniquement les fichiers statiques et fonctionne sans paquet tiers.
- Documenter les structures de données avec JSDoc, notamment les types, les propriétés et les valeurs facultatives.
- Privilégier les fonctions métier pures. Fournir l’état, les événements et les configurations en arguments. Éviter les mutations des entrées et les effets de bord dans les calculs.
- Ne jamais inventer de règle sportive ou tactique. Rendre les choix non définis configurables et documenter les paramètres à renseigner. Ne pas imposer de valeur implicite sans validation.

## Séparation des responsabilités

- `src/core/` contient les règles sportives et les transitions d’état indépendantes de l’interface.
- `src/tactics/` regroupe les configurations et calculs tactiques, séparés des règles de match. Distinguer les valeurs de configuration du code qui les applique.
- `src/ui/` gère les interactions, le rendu HTML et SVG et la coordination des appels aux autres modules.
- `src/storage/` isole la persistance locale et les entrées et sorties JSON et CSV.
- `src/stats/` calcule les indicateurs individuels et collectifs à partir des données de match.
- `data/` accueille les données de référence séparées du code et des configurations tactiques.
- `tests/` regroupe les tests avec `node:test` et `node:assert/strict`.

Garder le DOM et les accès au stockage hors des calculs de `core`, `tactics` et `stats`. Le serveur ne doit exposer que les ressources publiques nécessaires à l’interface.

## À chaque étape

1. Lire le README, examiner le code et les tests existants avant toute modification.
2. Préserver les fonctionnalités validées. Limiter les changements au périmètre demandé et justifier toute réécriture nécessaire.
3. Ajouter des tests unitaires pour toute nouvelle logique métier, y compris les cas limites et les variantes configurables pertinentes.
4. Mettre à jour la documentation des choix d’architecture, des structures et des paramètres concernés.
5. Exécuter `npm test` (ou `node --test` directement). Indiquer la commande utilisée, le résultat et les éventuelles limites de vérification.

## Console de match

- Conserver les commandes permanentes à gauche, le terrain complet au centre et le geste en préparation, l’historique et les points à droite. En portrait, réorganiser les panneaux en conservant toutes les fonctions. Prévoir des cibles de 44 × 44 pixels au minimum et tester le défilement indépendant de l’historique.
- Réserver le formulaire détaillé aux corrections avancées. Utiliser des boutons français, le clavier et le terrain pour la saisie ordinaire, sans liste de joueurs parallèle ni interaction dépendant du survol.
- Préparer les sélections avec les fonctions pures de `src/core/action-draft.js`. Garder les champs inconnus à `null`. Limiter les présélections aux presets configurables et en afficher la provenance. Définir les gestes exclusivement dans `ActionDefinitions` de `data/action-definitions.js`. Les fichiers `data/techniques.js` et `data/notation.js` restent des projections de compatibilité.
- Distinguer strictement le brouillon `view.draft`, les gestes enregistrés `set.events` et les échanges validés `set.rallies`. Sauvegarder le brouillon séparément dans IndexedDB et le JSON. L’exclure des CSV et des indicateurs. Préserver la relecture des anciennes archives.
- `src/ui/main.js` orchestre la saisie. `src/ui/console.js` présente les options. `src/ui/court.js` dessine les joueurs et les zones sans règle sportive. Conserver la séparation entre placement théorique, destination, chute observée et contact réel.
- **Enregistrer** ajoute un événement, **Annuler** vide le brouillon et la flèche courbe annule la dernière transition du match. Seules les commandes de point modifient le score pendant la saisie. Ne déduire aucun geste manquant du point ou du plan affiché.

## Catalogue et notation des gestes

- Déclarer les libellés, codes stables, raccourcis, choix autorisés, champs principaux et secondaires, ordre clavier, modes de terrain et contraintes de chaque geste dans le catalogue. Réutiliser le rendu commun. Les détails facultatifs occupent temporairement la place de l’historique sans décaler les commandes principales.
- Préserver les codes historiques de qualité. Le score de qualité 0 à 4 se déduit uniquement de la note observée. Ne déduire aucun résultat objectif d’une note, ni la qualité d’une passe du geste suivant.
- Conserver les anciennes techniques à la relecture. Ne pas réinterpréter un ancien libellé comme une observation supplémentaire. Tester la reprise du journal et du brouillon avec les archives antérieures.
- Distinguer les participants au contre, la confirmation de la liste et le contact réel. Le nombre reste inconnu tant que la liste n’est pas confirmée. Garder la défense tactique indépendante de ces observations.
- Calculer les indicateurs depuis les événements dans `src/stats/observations.js`. Partager le traitement des fautes en double entre le moteur, les statistiques et les exports.
- Utiliser `fieldsFor` pour l’ordre des champs selon l’équipe et `shortcuts` pour les chiffres des boutons et du clavier. Partager les contraintes de destination entre le terrain, la correction et la validation.
- En correction, conserver les observations historiques inchangées et les champs inconnus. Dans les répartitions du journal, distinguer une réponse négative explicite, une note zéro et une information absente.

## Interactions du terrain

- Déclarer les modes du terrain dans le catalogue. Utiliser les mêmes transitions de brouillon pour le clavier et tous les Pointer Events dans `src/ui/court-input.js`. Les modes spatiaux donnent priorité au point touché, y compris derrière un maillot. Le mode `VIEW_ONLY` reste inactif.
- Conserver les suggestions à l’affichage jusqu’à sélection explicite. Accepter les gestes observés atypiques sur les joueurs présents sans modifier les règles du match, attribuer une faute ou déplacer un joueur du plan.
- Calculer les coordonnées avec la matrice SVG courante. Séparer les maillots qui se chevauchent uniquement dans le rendu. Garder les zones conventionnelles de `src/core/spatial.js` indépendantes des postes. Préserver les coordonnées absentes et les sorties sans zone dans les corrections, le JSON et les CSV.
- Vérifier les sélections après rotation, changement de plan et redimensionnement. Tester la reprise de brouillons anciens et les commandes de maillot facultatives.

## Saisie assistée

- Garder le parcours principal dans `ActionDefinitions.keyboardOrder`, les transitions pures dans `src/core/assistance.js` et les combinaisons configurables dans `src/core/shortcuts.js`. Réserver la gestion du focus et des dialogues à l’interface. Limiter Tab au parcours actif et conserver une sortie accessible.
- Distinguer `view.keyboardField` du champ et du mode du terrain dans `ActionDraft`. Résoudre les postes à partir des joueurs effectivement en jeu. Une zone saisie par chiffre conserve des coordonnées inconnues. Tester les mêmes observations au clavier, sur le terrain et en saisie mixte.
- Conserver les préférences clavier dans IndexedDB séparément du match. Protéger les brouillons renseignés lors des changements d’action. Une suggestion seule ne produit jamais un événement. Seule la commande explicite d’attaque adverse ajoute une attaque lors du passage en défense.
- Appeler la même validation de point pour les boutons et le clavier. Un éventuel `finalEvent` et le point forment une seule transition annulable et rejouable. Tester aussi le refus, la confirmation du retour du libéro, la réouverture et la reprise JSON.

## Presets

- Déclarer les valeurs initiales de chaque geste dans `ActionDefinitions.preset`. Utiliser `prepareDraft` de `src/core/presets.js` pour la console et l’aperçu. Appliquer les priorités dans cet ordre, saisie manuelle, contexte, joueur, geste, puis valeur inconnue. Conserver un effacement volontaire, y compris lors d’un changement d’auteur.
- Distinguer une option individuelle absente qui hérite de la valeur générale et un `null` explicite qui désactive le champ. Séparer `suggestedActorId` et `actorId`. Ne présélectionner aucune position, aucun participant au contre ni contact réel.
- Conserver les préférences dans IndexedDB séparément du match. Une configuration seule ne suffit jamais à valider un geste. Réutiliser la validation habituelle après sélection explicite. Le réglage par geste peut remplacer celui du profil.
- Préserver `fieldSources` dans le brouillon, les événements, les corrections, le JSON et le CSV. Le rejeu doit accepter les anciennes archives sans inventer leur provenance ni consulter les réglages du jour. Tester aussi les rotations et le libéro.

## Saisie accélérée et correction

- Utiliser `nextDraft` et les presets du joueur présent. Garder la suggestion distincte d’une sélection. Pour une passe accélérée, attendre une sélection explicite du destinataire et passer par la même validation au clavier et sur le terrain. Laisser Tab et Maj+Tab parcourir les valeurs préremplies.
- Corriger le dernier geste avec `src/core/quick-edit.js`, sans appliquer les presets du jour aux observations passées. Conserver le brouillon suspendu dans `view.quickEdit`. Recalculer les suggestions dépendantes en préservant les saisies manuelles et les effacements.
- Limiter les déductions de `src/core/continuity.js` au résultat en jeu entre gestes adjacents compatibles du même échange. Préserver les observations explicites, signaler les incohérences et rétablir le résultat antérieur si la preuve disparaît. Tester correction, suppression, annulation et rejeu des archives sans `contextVersion`.

## Résultats contextuels et points

- Déclarer les commandes explicites dans `ActionDefinitions.quickResults`. Partager `resultInput` et `submitResult` entre clavier et boutons. Conserver la sélection simple du résultat en mode détaillé et en correction. Une note seule ne valide jamais le point.
- Utiliser `validatePoint` avec `finalEvent` pour un résultat terminal. Conserver `inputBefore` dans la transition annulable et son rejeu, à l’écart des statistiques. Préserver la protection par identifiant d’échange, les confirmations du libéro et le choix d’un point seul sans attribution.
- Signaler les notes manuelles incompatibles. Réserver les notes déduites aux correspondances documentées, respecter un effacement volontaire et les réévaluer lors des corrections. Tester les doubles appuis, le décompte des interactions, l’annulation après reprise et la réouverture.

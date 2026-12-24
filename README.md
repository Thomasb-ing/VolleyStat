# VolleyStat — Suivi de match

Projet d’application locale de statistiques et de suivi tactique pour le volleyball en salle à six joueurs.

Le moteur suit les deux équipes, les rotations, le service, les changements et le résultat des sets. Le terrain affiche les six joueurs de notre équipe. Les vues Réception, Attaque et Défense utilisent les formations 5-1.

**Sauvegarde automatique dans IndexedDB.** Le brouillon et les gestes validés sont enregistrés séparément sur ce navigateur, même au milieu d’un échange. Le bouton **Matchs** affiche l’état de l’écriture. Exporter régulièrement une copie JSON, en particulier après chaque set.

![Console avec réception et passe enregistrées, attaque en préparation vers la zone 5 adverse](docs/results.png)

## Lancer l’application

Utiliser Node.js 20 ou plus récent avec npm et un navigateur compatible avec les modules ES6. Une fois ces outils disponibles, tout fonctionne hors connexion. Aucun `npm install` ni aucune compilation ne sont nécessaires.

1. Ouvrir un terminal à la racine du projet, dans le dossier contenant `package.json`.
2. Exécuter `npm start` ou, sans npm, `node server.js`.
3. Ouvrir [http://127.0.0.1:8080/](http://127.0.0.1:8080/) dans le navigateur de la même machine. Au premier lancement, le terrain propose deux effectifs fictifs modifiables. Au retour, l’application propose de reprendre le dernier match actif s’il est inachevé.
4. Garder le terminal ouvert pendant l’utilisation. Arrêter le serveur avec `Ctrl+C`.

Utiliser l’adresse HTTP locale pour que le navigateur charge correctement les modules ES6. L’ouverture directe de `index.html` via `file://` peut bloquer leur chargement. L’interface s’adapte aux dimensions d’une tablette. Le serveur écoute uniquement sur la machine qui le lance, donc une tablette distincte ne peut pas accéder au serveur du Mac via le Wi-Fi.

## Sauvegarder et retrouver ses matchs

![Gestion locale des matchs et actions disponibles pour chaque match](docs/matches.png)

Ouvrir **Matchs** dans le bandeau ou accéder à [Mes matchs](http://127.0.0.1:8080/#matchs). La liste présente le score, le set, la date de modification et les premiers caractères de l’identifiant. Elle est triée du plus récent au plus ancien.

- **Nouveau match** ouvre la composition initiale. Valider pour créer un match indépendant. On peut aussi commencer directement sur le terrain avec les effectifs de démonstration. La première saisie crée alors la sauvegarde.
- **Reprendre** rouvre le terrain, les rotations, les joueurs réellement présents, les plans, les actions en cours et l’historique d’annulation. Le brouillon de geste, la vue et les variantes de défense sont restaurés. Le dernier point validé reste réversible.
- **Consulter** ouvre en lecture seule les compositions en jeu, l’échange inachevé et le journal des points. **Dupliquer** crée une copie indépendante à l’état actuel, avec un nouvel identifiant de match.
- **JSON** télécharge une sauvegarde complète. **Importer JSON** contrôle le fichier et son historique avant insertion. Un fichier identique est ignoré. Si le même identifiant existe avec un contenu différent, fermer pour annuler ou choisir **Importer comme copie**. La version locale est conservée.
- **CSV · ZIP** télécharge les sept tables d’analyse. **Supprimer** demande une confirmation et retire définitivement la sauvegarde sélectionnée de ce navigateur.

### Avant de fermer le navigateur

Attendre l’indication **Enregistré**. Les sélections du brouillon, le score, les changements, les annotations, les corrections, les annulations et les validations de points déclenchent une transaction locale. Les données encore dans un formulaire ouvert et les brouillons de l’éditeur tactique attendent leur validation. Utiliser **Enregistrer** dans l’éditeur pour appliquer les plans.

Si **Non enregistré** apparaît, garder l’onglet ouvert et utiliser **Matchs → Exporter la saisie non enregistrée en JSON**. Une fermeture brutale pendant une écriture peut perdre la dernière modification. En cas de conflit entre onglets, l’écriture obsolète est refusée. Sauvegarder la saisie concernée en JSON avant de recharger.

Le stockage dépend du navigateur, du profil et de l’origine exacte de la page. Utiliser toujours la même adresse, protocole et port compris. Par exemple, `localhost` et `127.0.0.1` ont des espaces séparés. Le mode privé, l’effacement des données du site, un manque d’espace ou une limite de quota peuvent faire disparaître les données ou empêcher une écriture. Voir la [documentation MDN sur les quotas et l’éviction](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria).

**Conserver régulièrement un export JSON hors du navigateur**, notamment avant une mise à jour, un changement d’appareil ou un nettoyage du navigateur. Les fichiers contiennent les noms et les observations individuelles. Les conserver dans un emplacement approprié. Aucune donnée de match n’est transmise à un serveur distant.

## Préparer un match

1. Avant la première saisie, ouvrir **Composition** sous le terrain. Renseigner les noms des équipes, puis les numéros, noms, rôles et postes dans **Notre équipe** et **Adversaire**. Les deux effectifs de démonstration peuvent servir de base.
2. Choisir six titulaires par équipe. Attribuer un poste déjà occupé permute les deux affectations. Le banc accueille les remplaçants et les libéros. Le numéro de maillot doit être unique dans son équipe, l’identifiant interne reste indépendant du numéro.
3. Choisir l’équipe au **Premier service**. Son joueur au poste 1 sert. Pour changer le serveur, modifier sa place de départ en respectant les contrôles de composition.
4. Vérifier **Format et règles**, puis choisir **Démarrer le match**. La validation signale les incohérences sans écraser le match en cours.

Le contrôle 5-1 est activé pour notre équipe et facultatif pour l’adversaire. Il vérifie la présence d’un joueur de chaque rôle hors libéro et trois paires opposées à trois postes de distance. Ces contraintes relèvent du système tactique choisi. Les libellés RA 1 et RA 2 désignent les réceptionneurs-attaquants.

## Suivre le match

- Sélectionner une action à gauche ou garder le geste proposé en bleu. L’application propose le serveur au poste 1. Toucher le joueur qui a réellement servi, même en cas d’erreur dans l’ordre de service. Le terrain sert à choisir les joueurs et les zones. Le panneau de droite réunit les détails facultatifs et les commandes de validation.
- **Point gagné** attribue un point à notre équipe. **Point perdu** l’attribue à l’adversaire. Si le vainqueur recevait, il tourne et prend le service. Le bandeau du haut affiche le nouveau serveur et les sets gagnés.
- Le badge sous le terrain indique le poste du passeur. À partir de P1, les reprises de service successives donnent P6, P5, P4, P3, P2 puis P1. Si l’ordre courant ne comporte pas un unique passeur après un remplacement classique, le badge affiche « — ».
- Toucher le numéro du set pour ouvrir le **journal des points**. Déplier **Répartition des gestes** sous le nom de chaque équipe pour consulter les observations du match, échange en cours compris.
- Après la première saisie, **Composition** affiche les postes, les lignes, les joueurs réellement en jeu et les joueurs inscrits dans la rotation. Un nouveau match nécessite une confirmation si des données existent.
- La **flèche courbe** dans l’en-tête Échange restaure la dernière saisie validée, y compris les actions d’un échange validé, le score, le service, les changements, les rotations et le résultat éventuel du set ou du match. Après le démarrage du set suivant, une première annulation revient à la fin du set précédent.
- À la fin d’un set, les points sont bloqués. Choisir **Set suivant** pour réaffecter les postes parmi les effectifs du match et valider le premier service. Les compositions de départ précédentes sont proposées. Le service initial alterne par défaut, avec possibilité de dérogation locale. Au décisif, sélectionner l’équipe issue du tirage au sort.

### Enregistrer un échange

En paysage, les trois colonnes occupent environ 18 %, 47 % et 35 % de la largeur. L’historique défile indépendamment. En portrait sur tablette, le panneau de saisie et l’historique passent sous le terrain. Sur téléphone, les panneaux s’empilent et les deux boutons de point restent en bas de l’écran.

1. Choisir le geste ou garder la suggestion. Toucher le **maillot** de l’auteur réel. Un contour doré le repère sur le terrain. Toucher son numéro en haut du panneau pour corriger l’auteur.
2. Pour une saisie minimale, toucher **Enregistrer** immédiatement. Pour préciser le destinataire d’une passe, toucher son maillot avant de valider. En réception et en défense, cette option se trouve sous **Plus de détails**. Un anneau vert l’identifie.
3. Vérifier les valeurs **Auto** en pointillé. Toucher une autre valeur pour la modifier ou toucher la valeur proposée pour la confirmer manuellement. Une seconde pression sur la même valeur la retire. Le clavier permet aussi de vider directement le champ actif avec Suppr.
4. **Enregistrer** ajoute une ligne à l’échange et prépare le prochain geste probable. **Annuler** ou Échap vide uniquement le brouillon. Si le brouillon contient une observation, changer de geste propose de revenir au brouillon, de l’abandonner explicitement ou de l’enregistrer s’il est valide. La flèche **→** sous le terrain ignore la suggestion sans ajouter de contact fictif.

**Plus de détails** remplace temporairement l’historique par les champs secondaires. Les boutons principaux et le score restent en place. Faire défiler ce panneau si nécessaire. Le même bouton réaffiche l’échange. Chaque détail est facultatif.

### De la réception à l’attaque

Après une réception ou une défense enregistrée **ballon en jeu**, le terrain demande directement le destinataire de la passe si le passeur est proposé. Vérifier le numéro en pointillé. Si un autre joueur prend la deuxième touche, utiliser **Changer le passeur** ou **J**, puis sélectionner son maillot, y compris celui du libéro. En l’absence de passeur identifié, choisir d’abord l’auteur.

Pour activer la passe en un clic, ouvrir **Presets → Passe → Validation automatique → Au clic sur le destinataire**, puis **Enregistrer**. Pour revenir à la validation manuelle quel que soit le profil, choisir **Désactivé**. Le profil Assisté utilise la validation manuelle par défaut.

- Pour une passe haute à deux mains, vérifier **Dix doigts**, puis choisir **Plus de détails → Tempo → Haute**. Toucher ensuite le destinataire. En mode accéléré, ce choix enregistre la passe telle qu’affichée et propose l’attaque avec les réglages de ce joueur. En mode manuel, terminer par **Enregistrer**.
- Pour une deuxième main, passer directement à **Attaque**, choisir l’auteur puis **Plus de détails → Deuxième main**. La passe proposée reste absente du journal. Un renvoi direct peut aussi être indiqué dans le résultat de la réception.
- Au service de notre équipe, vérifier le serveur proposé au poste 1 et sa technique individuelle si elle est configurée. Toucher la cible facultative ou valider directement. **Changer le serveur** permet de saisir un autre joueur.

| Geste | Saisie et observations |
| --- | --- |
| Service | Flottant, smashé lifté, tendu ou autre. Cible dans le camp adverse. L’appui au sol ou en suspension est indépendant de la technique. |
| Réception | Manchette, dix doigts ou autre. Dans les détails, renseigner la position réelle, la destination ou le destinataire. |
| Passe | Dix doigts, manchette, une main ou autre. Le tempo, la direction et l’origine prévue sont trois champs distincts. |
| Attaque | Frappée, enroulée, feinte ou bidouille, autre. Choisir la zone adverse et éventuellement l’origine offensive. « Contrée » signale un point adverse au contre. |
| Défense | Manchette, dix doigts, une main ou autre. Le plongeon, le pancake et la position réelle sont indépendants. Une réponse « Non » reste distincte d’une donnée absente. |
| Contre | Toucher les participants réels au contre. Retoucher un maillot le retire. **Liste complète** confirme que tous les participants sont identifiés et affiche Simple, Double, Triple ou l’effectif observé au-delà de trois. Toute modification de la liste annule cette confirmation. |
| Free ball | Manchette, dix doigts, une main ou autre. Indiquer une destination si elle est connue. |
| Faute | Filet, rotation, contact irrégulier, franchissement ou autre. Toucher un joueur ou **Faute d’équipe**. Une faute déjà enregistrée comme résultat du geste précédent de la même équipe ne doit pas être ressaisie. |

**Contact réel** permet de choisir le participant qui a effectivement touché le ballon. Les participants ne sont jamais tous crédités du contact. En cas de tentative sans contact, laisser ce champ vide. Le résultat « Ralenti » laisse l’échange ouvert. Le nombre théorique de contreurs du plan défensif n’intervient pas.

### Sélection sur le terrain

Le texte sous le terrain indique ce que le prochain toucher va sélectionner. Les maillots gris sont des cibles directes pour la souris, le doigt et le stylet. Si deux maillots se superposent, le rendu les écarte et un trait relie chaque maillot décalé à son emplacement tactique. La composition et les coordonnées du plan restent intactes.

- Le **contour pointillé** signale une suggestion. Le serveur vient de la rotation, le passeur de son rôle s’il est unique et l’attaquant de la passe immédiatement précédente si son destinataire est connu. **Enregistrer n° …** ou Entrée confirme le geste et le joueur affiché. Utiliser **J** pour choisir un autre auteur.
- Pour une **passe**, le choix du destinataire confirme aussi le passeur proposé. En validation manuelle, une flèche en pointillés les relie. **Changer le passeur** réactive la sélection de l’auteur.
- Les **arcs violets** distinguent les participants observés au contre. Les crochets du plan défensif indiquent les contreurs prévus. La saisie accepte aussi un joueur arrière ou un libéro, sans attribuer automatiquement une faute ni modifier le plan.
- En **service** et en **attaque**, le terrain passe directement à la destination lorsque l’auteur est proposé ou choisi. Toucher la cible adverse ou la marge turquoise au-delà des lignes pour une sortie localisée. **Sortie** indique une sortie sans coordonnées précises. **Effacer** retire le repère actif. On peut enregistrer le geste sans aucune cible.
- **Départ**, **Destination**, **Chute** et **Position réelle** donnent la priorité à l’endroit touché, même sous un joueur. Le repère sombre marque le départ, le bleu la cible, le rouge la chute et la croix violette l’intervention observée. La liaison en pointillés entre deux coordonnées est un schéma indicatif. Aucune trajectoire n’est mesurée.
- Au clavier, sélectionner une zone par Tab puis Entrée ou Espace. Cette saisie conserve uniquement le camp et le numéro de zone. Pour une **Position réelle**, déplacer le repère avec les flèches par pas de 10 cm puis valider avec Entrée.

**Autre** sous Attaque adverse donne accès aux autres gestes adverses et à l’action non identifiée de notre équipe. **Fin du point** dans l’en-tête Échange consigne la cause indépendamment du brouillon.

### Notation de 0 à 4

| Note | Code conservé | Réception | Attaque |
| --- | --- | --- | --- |
| 0 | `FAULT` | Faute | Échec terminal |
| 1 | `NEGATIVE` | Négative | Adversaire avantagé |
| 2 | `NEUTRAL` | Exploitable | Neutre |
| 3 | `POSITIVE` | Positive | Adversaire mis en difficulté |
| 4 | `PERFECT` | Parfaite | Point gagnant |

Les libellés complets apparaissent dans le titre du groupe après sélection. Une note absente vaut `null`. La faute autonome conserve sa seule note possible, 0. Un geste non identifié reste sans note. **Qualité** et **Résultat** sont saisis séparément. La note 4 d’une attaque ne renseigne aucun résultat et ne modifie aucun score. Une attaque gagnante ne note jamais la passe précédente. Pour un service, une attaque ou un contre, « Inconnu » enregistre un résultat explicitement indéterminé (`UNKNOWN`). Laisser le groupe vide conserve `null`.

### Enregistrer un geste et son résultat en une touche

Dans la console de notre équipe, les boutons **Valider le geste** confirment l’auteur affiché et enregistrent immédiatement le résultat choisi. **Nous +1** et **Adv. +1** terminent aussi l’échange. **Suite** laisse le score inchangé. Vérifier le numéro proposé avant d’appuyer. Pour un contre, désigner au moins un participant. La liste complète et le contact réel restent deux informations distinctes.

| Geste | W · Nous +1 | Z · Adv. +1 | K · Suite | Maj+K · Selon le geste |
| --- | --- | --- | --- | --- |
| Service | Ace | Faute | Ballon en jeu | — |
| Réception | — | Faute directe | Ballon en jeu | — |
| Passe ou free ball | Point gagnant | Faute directe | Ballon en jeu | — |
| Attaque | Attaque gagnante | Faute directe | Ballon en jeu | Contrée perdante · Adv. +1 |
| Défense | — | Défense ratée | Maintenue en jeu | Exploitable · Suite |
| Contre | Contre gagnant | Faute de contre | Ballon en jeu | Ballon ralenti · Suite |
| Faute individuelle ou d’équipe | — | Valider la faute | — | — |

**Parcours mesuré dans WebKit avec les presets initiaux**, dès que la réception est proposée au service adverse. Chaque toucher ou frappe compte pour une interaction, sans saisie de zone facultative.

1. Toucher le réceptionneur au poste 5 ou taper **5**.
2. Choisir **Ballon en jeu** ou **K**.
3. Toucher le destinataire au poste 2 ou taper **2**.
4. Confirmer la passe par **Enregistrer** ou **Entrée**.
5. Choisir **Attaque gagnante** ou **W**. Le score, le service et la rotation sont mis à jour ensemble.

Avec la passe en un clic activée dans Presets, l’étape 4 disparaît. Il reste **quatre interactions**. Ces mesures excluent le réglage initial, les ajustements facultatifs et les confirmations exceptionnelles comme le retour du libéro.

**Qualité et résultat.** Pour ces commandes, une attaque gagnante correspond à 4, une attaque contrée pour un point adverse et une faute terminale à 0. La note calculée porte la mention « déduit ». Une note volontairement effacée reste absente. Un ace ou un contre gagnant seuls ne fixent aucune note maximale. En défense, **Défense exploitable** indique explicitement 2 et ballon en jeu. **Défense ratée** enregistre le résultat terminal `FAULT`. **Ballon maintenu en jeu** conserve la note compatible déjà affichée, éventuellement inconnue. Une note manuelle incompatible bloque la commande et un message indique le conflit. Modifier ou effacer la note, puis recommencer. Une correction qui conserve une contradiction est signalée dans le journal.

**Autres résultats et corrections.** Ouvrir **Plus de détails → Résultat** ou taper **O** pour modifier uniquement le résultat du brouillon, par exemple un retour direct ou une tentative de contre sans contact. **Enregistrer** et **Entrée** seuls enregistrent le geste sans changer le score. Les commandes groupées sont désactivées en correction et pour les observations adverses.

**Point gagné et Point perdu** restent disponibles pour un échange incomplet ou vide. Ces commandes ne modifient jamais le résultat du geste précédent et ne lui attribuent aucune responsabilité. Une suggestion vide reste sans effet. Par défaut, un brouillon renseigné ouvre un choix entre revenir à la saisie, donner le point seul ou inclure le geste si sa validation est possible. L’option **Inclure le geste valide dans le point sans demander** automatise ce dernier choix pour un geste déjà valide. L’auteur seulement suggéré exige une confirmation explicite. La cause facultative **Fin du point** reste indépendante du résultat du geste.

La flèche courbe ou **Ctrl+Z / ⌘ Z** annule le geste et le point ensemble et retrouve le brouillon précédent. **Rouvrir** conserve le dernier geste pour le corriger avec **F4**, puis valider à nouveau le point.

### Corriger et rouvrir

- **Corriger** ou **F4** charge le dernier geste de l’échange en cours dans la console. Le brouillon suivant est mis de côté, y compris en cas de rechargement. Les points et la validation automatique sont suspendus. **Entrée** applique les modifications. **Échap** revient au brouillon intact. Changer le destinataire d’une passe met à jour l’attaquant proposé et ses presets en préservant les observations manuelles.
- Une incohérence entre deux gestes, par exemple un autre geste après une faute, déclenche un avertissement dans l’historique et le journal. Vérifier les observations avant de les corriger. Une mention **déduit** indique que le geste suivant confirme la poursuite du jeu.

- Toucher une ligne de l’historique pour ouvrir le formulaire de correction avancée ou supprimer le geste. La flèche courbe de l’historique restaure aussi une suppression ou une correction.
- Après validation, **Rouvrir** revient à l’instant précédant le point, avec les actions, le score, le service, la composition et les rotations d’origine. Corriger puis valider à nouveau. Le journal contient alors un seul point pour cet échange.
- Si d’autres saisies ou un changement de set ont suivi, les annuler d’abord pour éviter de les perdre par inadvertance. Le journal accessible par le numéro de set affiche les actions et les résultats des échanges validés.

### Changements entre échanges

Ouvrir **Changements** avant de saisir la première action de l’échange, choisir l’équipe puis le type de changement. Utiliser la flèche courbe de l’historique pour annuler un changement.

- **Libéro** permet de choisir le joueur arrière à remplacer. Réouvrir le panneau pour faire revenir ce même joueur. La permutation ne change pas les six places dans l’ordre de service. Si une reprise de service placerait le libéro en ligne avant, le point et le retour sont soumis ensemble à confirmation. Fermer cette demande laisse le score intact. La sortie ne consomme aucun remplacement classique.
- **Remplacement classique** affecte le joueur entrant à la place du sortant. En mode strict, le titulaire peut revenir une fois pour son remplaçant, à la même place dans l’ordre, même après rotation. Les changements sur des places distinctes à la même interruption sont considérés comme une demande groupée. Les compteurs repartent à zéro à chaque set.

### Règlement et adaptations

Référence utilisée pour le moteur principal — [Règles officielles FIVB 2025–2028, édition française disponible](https://www.fivb.com/volleyball/the-game/official-volleyball-rules/). Les règles 6, 7.4, 7.6 et 12 guident le score, les postes et le service. Les règles 15 et 19 encadrent les changements ordinaires et le libéro.

| Paramètre | Valeur initiale et effet |
| --- | --- |
| Format | 3 sets gagnants. Le dernier set possible est le décisif, soit le cinquième par défaut. Pour un format en un seul set, régler aussi la cible du décisif. |
| Cibles | 25 points, 15 au décisif, avec 2 points d’écart et sans plafond. Ces trois valeurs sont modifiables. |
| Remplacements | 6 par équipe et par set, avec retour strict. Le plafond et la restriction de retour sont réglables séparément. |
| Libéro | Tout joueur arrière peut être remplacé. Un échange terminé sépare deux changements. Le service du libéro est interdit. Ces trois paramètres sont modifiables. |

L’application ne vérifie pas les positions des pieds au moment du service. Elle ne gère pas les sanctions, les blessures, les changements exceptionnels ou l’échange direct entre deux libéros. Le contrôle arbitral des demandes et des adaptations de compétition reste manuel.

## Réception et attaque 5-1

Le terrain reste entier dans les quatre vues. Dans **Réception**, le repère du passeur et les trois polygones indiquent la formation attendue. **Zones** et **Trajets** masquent ou affichent indépendamment les surfaces et les déplacements. Toucher le maillot réellement observé pour désigner le réceptionneur. Une zone ne désigne jamais son titulaire comme auteur du geste.

Après validation de la réception, l’onglet **Attaque** affiche les positions offensives. Changer d’onglet conserve le brouillon, le score et les postes.

Les six plans du [fichier de départ](data/tactics/5-1/serve-receive.json) sont des **exemples modifiables**. Ils proposent les deux réceptionneurs-attaquants et le libéro à la place du central arrière. Sans libéro, le central arrière reprend la troisième zone. Si le libéro remplace un réceptionneur-attaquant, il reprend sa zone et le central garde la troisième. La vue ne déclenche jamais une entrée de libéro.

### Éditeur

![Éditeur des zones et sommets en réception](docs/reception-editor.png)

Ouvrir **Réception → Éditer** ou [l’éditeur local](http://127.0.0.1:8080/#tactiques). Le lien **Match** revient à la saisie sans recharger la page. Pour préserver un match en cours, utiliser les commandes internes.

- Sélectionner P1 à P6. L’aperçu utilise les six titulaires du set. La case **Avec le libéro** simule sa présence à la place du central arrière lorsque l’effectif le permet.
- Choisir les positions à la frappe, les destinations après service ou l’attaque après réception. Faire glisser un joueur, saisir X et Y en mètres ou utiliser les flèches sur un joueur sélectionné au clavier. Dans les destinations, le passeur règle la cible bleue.
- Pour une zone, choisir le réceptionneur puis déplacer les sommets numérotés. Chaque polygone est indépendant. Des chevauchements ou des espaces libres restent possibles.
- **Annuler** restaure le brouillon précédent. **Exemple initial** rétablit uniquement la rotation affichée. **Enregistrer** applique les six plans et les conserve dans le stockage local du navigateur pour cette adresse et ce port. L’éditeur ne touche ni aux rotations ni à l’historique du match.
- **Exporter JSON** télécharge les six plans, y compris les modifications en cours. **Importer JSON** vérifie le format et les coordonnées avant d’ouvrir un brouillon. Choisir ensuite **Enregistrer**. Conserver un export pour changer de navigateur ou en cas d’effacement des données locales.

### Aide au placement

La [règle 7.4 de la FIVB 2025–2028](https://www.fivb.com/wp-content/uploads/2025/01/FIVB-Volleyball_Rules2025_2028-EN-v05.pdf#page=27) sert de référence pour la réception à la frappe. L’aide compare les abscisses des postes 4–3–2 et 5–6–1 et les profondeurs des paires 4–5, 3–6 et 2–1. L’égalité entre repères est acceptée. Les centres des cercles ne suffisent pas pour arbitrer la position des pieds. Les alertes ne bloquent aucune saisie. Elles ne s’appliquent ni aux trajets ni aux positions après réception.

Les exemples s’adaptent à l’ordre des paires du 5-1 de départ. Le placement à la frappe peut être réfléchi de gauche à droite selon l’ordre retenu. Les plans personnalisés restent associés aux rôles enregistrés. Vérifier leurs repères après un changement de composition. Si la composition rotationnelle ne fournit plus les six rôles distincts, l’application conserve les vrais joueurs dans la vue par postes et indique cette limite.

## Défense 5-1

![Défense en P1 sur une attaque adverse en 4, avec deux participants au contre et le résultat « Ballon ralenti »](docs/defense.png)

1. À gauche, **Poste 4**, **Poste 2**, **Centre** ou **PIPE** enregistre immédiatement l’attaque adverse et ouvre la défense de la rotation en cours. L’onglet **Défense** seul change uniquement la vue. Le triangle du poste 4 apparaît à notre droite, celui du poste 2 à notre gauche.
2. Les crochets repèrent les contreurs prévus. Le résumé indique les joueurs qui décrochent. **Zones** agit sur les couvertures. Les boutons **Simple**, **Double**, **Ligne** et **Diag.** modifient la variante affichée sans ajouter de geste.
3. Pour préciser une attaque déjà enregistrée, toucher sa ligne dans l’historique. Pour la détailler avant de l’enregistrer, passer par **Autre → Détailler une attaque adverse**, choisir l’origine et ouvrir **Plus de détails**. Toucher **Chute** puis la zone réelle de chute (repère rouge), ou **Contact** puis le joueur qui a effectivement touché le ballon. Ces deux observations sont indépendantes de la destination visée et des responsabilités prévues. Toucher **Enregistrer** pour ajouter l’attaque adverse.
4. Pour décrire le retour, garder **Défense** ou choisir **Contre**, puis sélectionner le joueur et enregistrer. Le défenseur ou le contact réel explicitement indiqué au contre complète l’attaque précédente si son contact est vide. Le statut avant dépend du poste rotationnel, selon la [règle 14.1.1 de la FIVB](https://www.fivb.com/wp-content/uploads/2025/01/FIVB-Volleyball_Rules2025_2028-EN-v05.pdf#page=36). La chute et les responsabilités théoriques n’attribuent aucune faute.

**Free ball** et les origines supplémentaires sous **Autre** restent en vue par postes, sans plan dédié.

### Personnaliser la défense

Ouvrir **Défense → Éditer** ou [l’éditeur de défense](http://127.0.0.1:8080/#defense-editor). Les [24 exemples de défense périphérique](data/tactics/5-1/defense.json) sont modifiables. Chacun propose quatre variantes indépendantes, avec un contre simple ou double orienté ligne ou diagonale.

- Choisir la rotation P1 à P6, l’attaque et la variante à utiliser. Dans **Positions prévues**, choisir les contreurs et déplacer les joueurs à la souris, au doigt, au clavier ou par saisie en mètres. Sélectionner un arrière pour échanger sa couverture avec un autre arrière.
- Dans **Zones de couverture**, choisir le joueur puis déplacer les sommets de son polygone. **Exemple initial** rétablit le couple rotation et attaque affiché, variantes comprises.
- **Enregistrer** conserve les plans et les variantes retenues dans le navigateur, séparément de la réception. **Exporter JSON** inclut le brouillon. **Importer JSON** vérifie le fichier avant de charger un brouillon à enregistrer. Revenir au **Match** par le lien interne pour conserver l’échange.

## Presets

Ouvrir **Presets** dans l’en-tête du match. Choisir le geste puis modifier les réglages généraux ou sélectionner un joueur dans **Par joueur**. L’aperçu simule sa sélection. Revenir à **Aperçu sans choix manuel** pour voir la proposition selon le service, la composition réelle et la dernière passe. **Enregistrer** applique les modifications au geste en cours et aux suivants. **Terrain sans enregistrer** abandonne les réglages en préparation. **Restaurer les valeurs initiales** puis **Enregistrer** réinitialise tous les gestes et tous les joueurs.

![Exemple de serveur configuré avec une technique individuelle flottante](docs/presets.png)

| Geste | Joueur suggéré au départ | Technique | Qualité | Résultat |
| --- | --- | --- | --- | --- |
| Service | Poste 1 si notre équipe sert | Selon le joueur | — | En jeu |
| Réception | — | Manchette | 3 · Positive | En jeu |
| Passe | Passeur en jeu si unique | Dix doigts | 4 · Parfaite | En jeu |
| Attaque | Destinataire de la dernière passe si elle précède directement l’attaque | Frappée | — | En jeu |
| Défense | — | Manchette | 2 · Exploitable | En jeu |
| Free ball | — | Manchette | — | En jeu |
| Contre, faute | — | — | — | — |

Un tiret indique un champ vide. Aucune zone, coordonnée ou participation au contre n’est proposée. Les presets concernent notre équipe. Le joueur suggéré peut être désactivé ou remplacé par un joueur précis, proposé seulement lorsqu’il est sur le terrain. Le libéro et le joueur qu’il remplace ont chacun leurs propres réglages. Pour un contre, la personnalisation individuelle s’applique si un seul participant est sélectionné. Un contre collectif utilise les valeurs générales.

Par exemple, choisir **Service** et régler la technique du n° 9 sur **Flottant**, puis celle du n° 7 sur **Smashé lifté**. Le changement de serveur adapte la technique proposée. Pour un joueur donné, **Réglage général** reprend le choix commun et **Désactivé** laisse le champ vide. Une saisie ou un effacement manuel reste prioritaire, même si l’auteur change. Le moteur consulte ensuite le contexte, puis les valeurs individuelles et enfin les valeurs générales. Un champ inconnu reste à `null`.

**Validation automatique** suit le profil par défaut. On peut la désactiver pour le geste ou l’activer après le choix explicite du destinataire pour une passe, le choix de l’auteur pour les autres gestes individuels, la sélection d’une faute collective ou la confirmation de la liste des contreurs. Ce réglage peut donc accélérer la saisie même en profil Assisté. Une simple proposition ne valide jamais de geste ni de point. **Après ce geste** permet de désactiver la proposition suivante sans modifier les suggestions de début d’échange.

**Les valeurs Auto conservées lors de la validation entrent dans les statistiques.** Vérifier les valeurs proposées avant validation ou désactiver les champs que l’on préfère laisser inconnus. Le journal signale les techniques, qualités et résultats conservés automatiquement. Un changement de réglage ne réécrit jamais les événements déjà validés.

Les préférences sont locales au navigateur dans IndexedDB, indépendantes du journal du match. Les réglages généraux sont communs aux matchs. Les choix individuels sont indexés par le nom d’équipe et l’identifiant du joueur, car plusieurs équipes peuvent utiliser les mêmes identifiants. Renommer une équipe change donc les réglages individuels retrouvés. Les exports de match conservent les valeurs retenues et leur provenance, sans embarquer les préférences du navigateur.

## Raccourcis et assistance

L’icône clavier en haut à droite ouvre l’aide et indique le profil actif. Sélectionner un geste pour activer le parcours. Le titre du panneau et la bordure bleue indiquent le champ piloté par les chiffres. La consigne sous le terrain indique ce que sélectionnera un toucher. On peut ainsi noter une attaque au clavier et viser sa destination directement sur le terrain.

| Commande | Touches par défaut |
| --- | --- |
| Service, réception, passe, attaque | S, R, P, A |
| Défense, contre, free ball, faute | D, C, F, X |
| Attaque adverse en 4, en 2, au centre, en PIPE | Alt+4, Alt+2, Alt+3, Alt+6 ou V, B, N, M |
| Point gagné, point perdu | + ou G, * ou L |
| Geste gagnant et point, faute ou défense ratée et point | W, Z |
| Ballon en jeu, résultat particulier du geste | K, Maj+K |
| Avancer sans saisir, revenir, quitter le parcours | Tab, Maj+Tab, F8 |
| Enregistrer, annuler le brouillon | Entrée, Échap |
| Corriger le dernier geste | F4 |
| Annuler la dernière transition enregistrée | Ctrl+Z ou ⌘ Z |
| Effacer le champ facultatif actif | − ou Suppr |
| Confirmer le joueur proposé | Espace |
| Auteur ou contreurs, destinataire | J, Y |
| Technique, qualité, résultat | T, Q, O |
| Destination, départ, détails | U, I, F2 |
| Confirmer la liste des contreurs, faute collective | H, E |

**Exemple avec les presets initiaux.** Taper `R 5 Entrée` enregistre une réception en manchette, positive, par le joueur du poste 5. Taper `2 Entrée` pour la passe au joueur du poste 2 ou simplement `2` si la validation accélérée est activée. La console propose ensuite l’attaque de ce joueur. Entrée confirme les valeurs affichées. Après une attaque maintenue en jeu, choisir l’origine de l’attaque adverse puis le défenseur, ou appuyer sur C pour le contre.

- Les touches 1 à 6 identifient les **postes actuels**, y compris celui du libéro. L’aide permet d’afficher les touches sur les maillots. Au contre, chaque chiffre ajoute ou retire un joueur. Tab passe au résultat. Seul H ou **Liste complète** confirme l’effectif.
- Pour une destination ou un départ, 1 à 6 indiquent la **zone** du camp concerné. Les coordonnées restent inconnues. Pour la technique et le résultat, suivre les numéros des boutons. La note va de 0 à 4 selon le geste. Tab conserve une valeur manquante.
- **Ignorer les champs préremplis en avance automatique**, dans l’aide clavier, permet de passer les presets du parcours principal. Tab et Maj+Tab gardent accès aux champs préremplis pour les modifier. J, T, Q et O permettent aussi de revenir directement au joueur, à la technique, à la qualité et au résultat.
- Tab et Maj+Tab parcourent les champs uniquement lorsque la console a le focus. Aux extrémités, la navigation ordinaire reprend. F8 donne le focus à l’aide. Les formulaires, fenêtres de dialogue et éditeurs gardent leur clavier habituel.
- Sur AZERTY, utiliser la rangée numérique sans Maj. Sur les claviers où le signe moins partage la touche 6, celle-ci saisit 6. Utiliser Suppr, le moins du pavé numérique ou personnaliser cette commande. Si Option ou Alt est intercepté, utiliser les lettres alternatives.

### Profils et personnalisation

**Assisté** est le profil par défaut. Il suit les champs usuels du geste avec validation manuelle. **Express** privilégie l’auteur et la validation. L’enregistrement dès la sélection du joueur est facultatif et désactivé par défaut. Un contre collectif garde sa validation manuelle sauf réglage spécifique dans Presets. **Détaillé** ajoute les autres choix principaux au parcours. F2 donne accès aux détails facultatifs. Changer de profil ou désactiver l’avancement automatique préserve les observations du brouillon.

Dans l’aide, activer une case, taper la combinaison souhaitée et choisir **Appliquer les touches**. Chaque commande, chiffres compris, accepte une alternative. Retour arrière retire une alternative. Les conflits doivent être résolus avant application. **Réinitialiser** puis **Appliquer les touches** rétablit les raccourcis initiaux. Les préférences sont communes aux matchs du navigateur pour cette adresse et ce port. IndexedDB les conserve séparément des archives de match. L’affichage des touches sur les maillots reste propre à la vue du match.

### Solution de dépannage sur macOS avec VS Code

Si le terminal ne trouve ni `node` ni `npm`, certaines versions de VS Code permettent d’utiliser leur moteur Node.js intégré. La commande suivante s’exécute à la racine du projet lorsque VS Code est installé dans `/Applications`.

```sh
ELECTRON_RUN_AS_NODE=1 "/Applications/Visual Studio Code.app/Contents/MacOS/Code" server.js
```

Pour exécuter les tests avec ce même moteur, remplacer `server.js` par `--test`.

## Exécuter les tests

```sh
npm test
```

Cette commande lance `node --test`. Les tests utilisent les modules natifs `node:test` et `node:assert/strict`. Ils vérifient les coordonnées, les compositions, les rotations, les points, les sets, les changements, l’annulation et les réponses du serveur en mémoire sans ouvrir de port. [Les tests des événements](tests/events.test.js) couvrent aussi les échanges longs, les contacts manquants, les résultats des gestes, les corrections, la réouverture et les validations répétées. [Les tests de la console](tests/action-draft.test.js) couvrent les saisies partielles, les gestes collectifs, les zones et la reprise JSON. Les [tests du terrain](tests/court-input.test.js) vérifient les six rotations, le libéro, les vues tactiques, les suggestions, les coordonnées, les sorties et les corrections. Les [tests de saisie assistée](tests/assistance.test.js) comparent les événements produits au clavier, par le terrain et par saisie mixte, les profils, les commandes personnalisées et les fins de point groupées. Les [tests des résultats](tests/results.test.js) vérifient les commandes contextuelles, le nombre d’interactions des deux parcours, les conflits de notation et la restauration du brouillon après un point. Les [tests des presets](tests/presets.test.js) couvrent les priorités, les changements d’auteur, les rotations, le libéro, les corrections et la reprise des réglages. Pour vérifier aussi l’écoute HTTP et le rendu dans le navigateur, suivre la procédure de lancement et essayer la saisie.

## Architecture

Le navigateur exécute directement les modules JavaScript. Le serveur Node.js écoute uniquement sur `127.0.0.1` et sert des fichiers statiques en lecture seule. Il ne contient aucune logique de match. Aucun service externe n’est sollicité.

| Emplacement | Responsabilité | État actuel |
| --- | --- | --- |
| `index.html` | Page d’entrée en français | Tableau de score, commandes et aide |
| `src/ui/` | Rendu et interactions | `main.js` coordonne les saisies, `keyboard.js` traite le focus, les commandes et leur personnalisation, `console.js` rend les boutons et les consignes, `recording.js` affiche l’historique, le journal et les corrections avancées, `dialog.js` fournit les formulaires communs, `match-controls.js` gère le match, `court-input.js` traite les Pointer Events et le clavier, `court.js` dessine le terrain |
| `src/core/` | Métier sans DOM | `match.js` ouvre et valide les échanges, `action-draft.js` prépare les gestes, `assistance.js` pilote le parcours et la décision de fin de point, `shortcuts.js` normalise les touches et vérifie les affectations, `spatial.js` valide les repères et détermine les zones, `events.js` valide les gestes et suggère la suite, `rotation.js` traite les compositions, `rally.js` conserve les transitions annulables |
| `src/tactics/` | Calculs sans DOM | `serve-receive.js` et `defense.js` valident les plans et calculent les formations. `geometry.js` contrôle les points et les polygones |
| `src/core/presets.js` et `field-sources.js` | Présélection et provenance | Résolution pure à partir de `ActionDefinitions.preset`, du contexte et des préférences. Suivi des corrections et des valeurs déduites |
| `src/ui/presets.js` | Réglages et aperçu | Édition d’une copie locale. La simulation utilise le même moteur que la console |
| `src/ui/tactics-editor.js` | Édition indépendante du match | Brouillon, glisser-déposer SVG, saisie numérique et aperçu par rotation |
| `src/stats/` | Calcul des indicateurs par joueur et par équipe | `observations.js` recalcule les fréquences par geste, les fautes, les participations et les contacts au contre |
| `src/storage/` | Persistance et transferts | `database.js` gère IndexedDB, `archive.js` la sérialisation et la reprise, `csv.js` les tables, `download.js` le ZIP et `tactics.js` les plans |
| `src/ui/library.js` | Gestion des matchs | Reprise, sauvegarde automatique, état de l’écriture et commandes de la page Matchs |
| `data/` | Données et paramètres | `demo.js` regroupe les effectifs et les rôles. [action-definitions.js](data/action-definitions.js) fournit le catalogue des gestes. `techniques.js` et `notation.js` en exposent des vues compatibles avec les anciens imports |
| `tests/` | Tests unitaires et techniques | Coordonnées, échange, match, formations, stockage et serveur |
| `server.js` | Serveur statique et liste des fichiers publics | Port local 8080 |

Les fichiers `.gitkeep` conservent les dossiers vides lors du versionnement. Ils pourront être retirés à l’ajout des premiers fichiers.

### Modèle métier

Les types sont documentés en JSDoc dans `src/core/`.

| Entité | Données et responsabilités |
| --- | --- |
| `Player` | `id`, `name`, `number` et rôle permanent parmi `SETTER`, `OPPOSITE`, `OUTSIDE_1`, `OUTSIDE_2`, `MIDDLE_1`, `MIDDLE_2`, `LIBERO`. |
| `Team` | Nom et effectif complet. Les identifiants sont uniques dans le match. |
| `Lineup` | `starters` conserve les six identifiants initiaux dans l’ordre des postes 1 à 6. `slots` prend en compte les remplacements classiques. |
| `RotationState` | Composition, décalage modulo six, paire libéro–joueur remplacé et changements du set. |
| `ActionDraft` | Geste préparé dans `view.draft`. Contient `teamId`, `actionType`, `actorId`, `recipientId`, `blockerIds`, `blockersComplete`, `blockTouchId`, `teamFault`, `technique`, `quality`, `outcome`, `attackType`, les détails facultatifs du catalogue, `origin`, `destination`, `observedPosition`, `landingZone`, `landingPosition`, `touchedBy`, `activeField` et `interactionMode`. |
| `GameEvent` | Geste observé, identifié par `eventId` et rattaché à un `rallyId`. |
| `CompletedRally` | Identifiant, numéro de set, scores avant et après, service initial, rotations et joueurs en jeu avant le point, événements, vainqueur, cause, version tactique et horodatages. |
| `SetState` | Numéro, cible, premier service, service courant, score, deux rotations, échange courant, échanges validés dans `rallies` et vainqueur. |
| `MatchState` | Équipes, règles, set courant, sets précédents, sets gagnés et vainqueur du match. |

La place du poste `p` dans le tableau de rotation est `(p - 1 + turn) % 6`. Incrémenter `turn` fait donc passer le joueur de 1 en 6, de 6 en 5, de 5 en 4, de 4 en 3, de 3 en 2 et de 2 en 1. La ligne est déduite du poste. Les postes 2, 3 et 4 sont avant, les autres arrière. La fonction `onCourt` distingue le joueur de l’ordre rotationnel et celui qui est physiquement présent.

La session contient l’état courant et une pile de transitions. Un point conserve `rallyStart` avant la première action, `before` juste avant la commande de point, puis `after` après validation. Si le point inclut un dernier geste, `finalEvent` conserve ce geste avec son identité et sa date pour le rejeu du journal et la réouverture. Les fonctions pures partagent les données inchangées entre états. L’annulation reprend directement `before` sans recalcul inverse.

### Catalogue et statistiques

[ActionDefinitions](data/action-definitions.js) associe chaque identifiant stable à son libellé, son raccourci, ses vocabulaires, ses champs principaux et secondaires, son ordre de navigation, ses modes de sélection et ses règles de validation. `fieldsFor(type, teamId)` filtre et ordonne les champs du panneau commun selon l’équipe. Les boutons et la saisie au clavier utilisent les mêmes correspondances `shortcuts` pour les techniques et les notes. Les [tests du catalogue](tests/action-definitions.test.js) parcourent toutes les valeurs disponibles.

Le terrain et la correction avancée appliquent la même contrainte de destination pour le service et l’attaque des deux équipes. La relecture conserve une ancienne destination, même si les consignes actuelles diffèrent. Corriger la note seule laisse cette destination intacte. La modification de la cible réactive le contrôle.

Les champs `serviceStance`, `tempo`, `direction`, `plannedAttackType`, `dive` et `pancake` sont transmis du brouillon à l’événement. `plannedAttackType` décrit l’intention du passeur. `attackType` indique l’origine de l’attaque observée. La confirmation `blockersComplete` permet de déduire `blockerCount` de `blockerIds`. Seul `blockTouchId` indique le contact explicite du nouveau formulaire de contre.

Le journal utilise [summarizeActions](src/stats/observations.js) pour calculer les fréquences par technique, qualité et résultat. La fonction accepte un filtre joueur facultatif en troisième argument. Dans `byAction[code].details`, chaque détail renseigné a sa propre répartition. Par exemple, deux défenses dont une seule porte la mention « Plongeon non » donnent deux gestes et une seule réponse négative. La taille du contre ne figure dans les fréquences qu’après confirmation de la liste.

Une participation au contre sans contact désigné est comptabilisée sans attribuer le résultat collectif à chaque participant. La saisie et la correction empêchent d’ajouter une faute déjà indiquée comme résultat du geste précédent de la même équipe. Pour les anciennes archives, le journal et les CSV comptent la faute une seule fois en conservant les deux événements. Une note zéro seule ne suffit jamais à établir une faute objective.

Le brouillon sépare `suggestedActorId` et `actorId`. Le dictionnaire facultatif `fieldSources` suit les valeurs de chaque champ. Les codes sont `MANUAL` (saisie explicite, y compris un effacement), `CONTEXT` (suggestion du match), `INDIVIDUAL` (joueur), `GENERAL` (geste) et `DERIVED` (calcul, par exemple le poste ou le nombre de contreurs confirmés). L’acceptation d’une suggestion via Espace garde sa provenance. La sélection directe d’un maillot est manuelle. L’événement utilise `playerId` à la place de `actorId`. Les anciens événements sans provenance restent lisibles. Le rejeu du journal ne consulte jamais les presets actuels.

### Saisie accélérée et continuité du jeu

- Les entrées `ActionDefinitions.quickResults` associent le bouton et la commande à un résultat, au vainqueur éventuel et à une correspondance de qualité quand celle-ci existe. [results.js](src/core/results.js) prépare une copie validée du geste. Les chemins clavier et tactiles appellent tous deux `submitResult`, puis `logEvent` pour poursuivre ou `validatePoint` avec `finalEvent` pour terminer. Une confirmation du libéro différée conserve l’identifiant de l’échange. Une erreur laisse le brouillon d’origine intact.
- La commande de point groupée conserve l’objet facultatif `inputBefore` dans l’historique d’annulation. Le brouillon et le champ clavier sont ainsi restaurables depuis IndexedDB et le JSON. Ils sont exclus des statistiques et du CSV. Le rejeu des archives précédentes reste compatible. Une modification du résultat recalcule ou retire uniquement une note précédemment déduite.

- [assistance.js](src/core/assistance.js) prépare le geste suivant avec `nextDraft`. Les sélections sur le SVG et au clavier passent par `refreshSelection` puis `autoRecord`. Seul un changement explicite de destinataire peut déclencher l’enregistrement accéléré d’une passe. La préparation, le déplacement du focus et la validation du point ne confirment jamais une suggestion seule.
- [quick-edit.js](src/core/quick-edit.js) reconstruit le dernier geste sans appliquer les presets actuels. `view.quickEdit` conserve son identifiant, le brouillon suspendu et le champ clavier. La correction transmet les changements au moteur existant, qui conserve l’identité et l’heure du geste.
- [continuity.js](src/core/continuity.js) examine les gestes adjacents du même échange lors d’un ajout, d’une correction ou d’une suppression. Une passe, une attaque ou un renvoi après réception ou défense de la même équipe, ainsi qu’une attaque après passe, peuvent confirmer `IN_PLAY`. Entre équipes, une tentative de réception ou de défense seule est insuffisante. Il faut un résultat explicite en jeu ou un renvoi direct sur cette tentative.
- Seuls les nouveaux événements marqués `contextVersion: 1` participent au calcul. Le moteur conserve les résultats manuels, les effacements explicites et les valeurs inconnues explicites. Une déduction porte `fieldSources.outcome = DERIVED`. Le champ `continuation` mémorise l’identifiant du geste justificatif et la provenance du preset précédent pour rétablir celui-ci ou la valeur absente lorsque le lien disparaît. Aucun geste, destinataire, placement, technique ou niveau de qualité ne découle de ce calcul. Les [tests de saisie accélérée](tests/fast-entry.test.js) couvrent aussi le rejeu des anciens journaux.

### Journal des événements

Les sets précédents sont dans `current.completed`, le set actif dans `current.set`. Ce dernier conserve l’échange en cours dans `rallyId`, `events` et `endCause`. Les vues tactiques existantes lisent encore `entries`, une projection compacte calculée à partir des événements. Une validation ajoute un échange à `rallies` et ouvre un nouvel échange. Les événements observés sont la source des futures statistiques. Les actions supprimées restent dans l’historique d’annulation et sont exclues des tables d’analyse.

- Les fonctions pures de [action-draft.js](src/core/action-draft.js) préparent un geste sans créer d’événement. `activeField` désigne la donnée à saisir et `interactionMode` le mode explicite du terrain. Le champ `view.keyboardField` pilote séparément la saisie numérique. Les parcours proviennent de `ActionDefinitions.keyboardOrder`. La reprise traduit en mémoire les anciens modes `auto`, `player` et `zone` selon le champ actif. `draftInput` convertit `actorId` en `playerId` et les paires camp/zone en `originSide`, `originZone`, `targetSide` et `targetZone`. Seul le passage par `logEvent` crée l’identité du geste et fixe son contexte de match. Le brouillon reste en dehors des statistiques et des CSV.
- Les actions disponibles sont `SERVICE`, `RECEPTION`, `SET`, `ATTACK`, `BLOCK`, `DIG`, `FREE_BALL`, `FAULT` et `UNKNOWN`. La réception de service et la défense sur attaque ont chacune leur code.
- `teamId` vaut `home` ou `away`. Le moteur retrouve `rotationalPosition` et `tacticalRole` à partir du `playerId` réellement en jeu. Le numéro de maillot sert à l’affichage. Un adversaire non identifié ou un geste inconnu peut avoir un joueur nul.
- `sequenceIndex` commence à zéro. Les corrections conservent les identifiants et l’horodatage ISO du geste. Une suppression renumérote les indices suivants. Un contact lié à une défense ou à un contre suit sa correction, sauf si l’observation a été remplacée manuellement.
- `originZone`, `targetZone`, `observedPosition`, `quality` et `outcome` valent `null` lorsqu’ils sont inconnus. Pour adapter la notation, modifier [ActionDefinitions](data/action-definitions.js). Les valeurs absentes restent possibles pour chaque geste.
- `tacticalFormationId` identifie le plan affiché à la saisie. `tacticalVersion` combine la version du format et une empreinte du contenu du plan. L’échange retient la première version connue ou, à défaut, celle affichée à la validation. Chaque geste garde sa propre référence, y compris si plusieurs plans se succèdent. Sans plan, ces champs restent nuls.
- `suggestNext` lit le dernier événement et le service. `skipSuggestion` avance la sélection sans écrire d’événement. `validatePoint` vérifie le `rallyId` avant d’appliquer le score et la rotation en une transition. Une répétition visant l’ancien identifiant reste sans effet. L’interface filtre aussi les doubles appuis pendant 500 ms après un point.

### IndexedDB et format JSON

La base `volley-stat` version 1 stocke les documents complets dans `matches`, les informations de liste et de révision dans `summaries` et le dernier identifiant actif et les plans personnalisés dans `settings`. Un match et ses entités imbriquées sont écrits ensemble. La transaction contrôle la révision précédente et publie le statut de réussite après validation. Les anciens plans de réception et de défense de `localStorage` sont repris au premier chargement si les préférences IndexedDB sont absentes.

La mise à jour est additive. La relecture conserve les anciennes structures d’événement et leurs codes. Une ancienne technique telle que « Haute » reste consultable et modifiable sans inférer un tempo ou une nouvelle technique. Les champs absents des anciens brouillons sont initialisés à `null` en mémoire. Les anciens journaux restent rejouables sans réécriture de la base ni migration destructive.

Le format de sauvegarde possède son propre `schemaVersion`, actuellement **1**. Une version différente ou manquante est refusée sans écriture. L’import ne fusionne jamais les actions de deux matchs.

| Champ JSON | Contenu |
| --- | --- |
| `matchId`, `createdAt`, `updatedAt`, `copyOf` | Identité, dates ISO et, le cas échéant, match d’origine |
| `match` | Équipes, joueurs, règles, sets, compositions, score, échanges validés et saisie en cours |
| `firstRallyId`, `history` | Identifiant initial et opérations permettant de reconstruire les états annulables avec les identifiants et dates d’origine |
| `tactics` | Plans actifs de réception, d’attaque et de défense et anciennes révisions utilisées |
| `view` | Brouillon de geste distinct du journal, vue, options d’affichage et variantes. Les anciens fichiers de version 1 sans brouillon sont acceptés |

La reprise rejoue les opérations dans une nouvelle session en mémoire et compare le résultat au match fourni. Ce format évite d’exporter à nouveau tous les échanges précédents pour chaque action annulable. Les [tests de stockage](tests/storage.test.js) vérifient les interruptions en cours d’échange, les versions, les réimportations et le contenu du ZIP.

### Tables CSV et jointures

Décompresser l’archive ZIP. Chaque fichier contient une ligne d’en-tête, même en l’absence de données. Le format utilise UTF-8 avec BOM, la virgule comme séparateur, le point décimal, des guillemets doubles et des fins de ligne CRLF. Dans Excel, utiliser **Données → À partir d’un fichier texte/CSV** et sélectionner la virgule si nécessaire. Les textes pouvant être interprétés comme des formules reçoivent une apostrophe de protection. Le JSON conserve les textes d’origine.

| Table | Grain et clés |
| --- | --- |
| `matches.csv` | Un match par `matchId`, ses équipes, le format et le résultat |
| `players.csv` | Un joueur par `matchId`, `teamId`, `playerId`, y compris les joueurs du banc |
| `sets.csv` | Un set par `setId`, relié à `matchId` |
| `rallies.csv` | Un échange par `matchId`, `rallyId`, relié au set. Un échange commencé figure avec le statut `in_progress` |
| `events.csv` | Une ligne par geste observé, identifié par `matchId`, `eventId`. Ordre par `setNumber`, `rallyIndex`, `sequenceIndex`. Comprend scores, service, rotations, joueur, rôle, zones et camps, coordonnées, technique, qualité, résultat, destinataire, faute collective et liens de contact. Les identifiants de `blockerIds` sont séparés par un trait vertical |
| `lineups.csv` | Six lignes par `lineupId`, une par `rotationalPosition`. Compositions initiales, avant chaque échange et courantes ou finales. Les colonnes `starterId`, `regularId` et `playerId` distinguent titulaire, joueur de rotation et joueur réellement présent |
| `tactical_formations.csv` | Plan JSON par `matchId`, `tacticalFormationId` et `tacticalVersion`, y compris les versions antérieures utilisées |

Les coordonnées facultatives dans `events.csv` sont `originX/Y`, `targetX/Y`, `observedX/Y` et `landingX/Y`, chaque paire étant répartie sur deux colonnes. Elles correspondent aux objets JSON `originPosition`, `targetPosition`, `observedPosition` et `landingPosition`. Les champs suffixés par `Side` et `Zone` indiquent le camp et la zone de chaque repère. Pour une sortie, `targetOut` vaut `true` et `targetZone` reste vide. Une correction de zone efface les anciennes coordonnées de ce repère. Corriger uniquement la qualité les conserve.

Dans `events.csv`, la colonne `fieldSources` contient ce dictionnaire en JSON ou reste vide si la provenance est inconnue. Les champs de détail sont exportés avec `qualityScore` (0 à 4), `blockersComplete`, `blockerCount`, `blockTouchId` et `countsAsFault`. Compter les lignes où `countsAsFault` vaut `true` pour éviter de compter deux fois une faute historique. Les lignes brutes, les codes `quality` et les résultats sont préservés.

Conserver `matchId` dans les jointures entre fichiers provenant de plusieurs matchs. Une copie partage les identifiants internes de son historique avec l’original. Relier `homeLineupId` et `awayLineupId` à `lineups.lineupId`. Pour retrouver un seul joueur, ajouter le poste ou l’identifiant du joueur à la jointure. Les valeurs inconnues restent vides, y compris les scores après un échange inachevé. Un zéro observé reste un zéro.

Exemples de lecture après extraction, avec les bibliothèques d’analyse installées séparément.

```python
import pandas as pd
import polars as pl

events_pd = pd.read_csv("events.csv", encoding="utf-8-sig", keep_default_na=False, na_values=[""])
events_pl = pl.read_csv("events.csv", null_values="")
```

### Coordonnées et rendu

Le terrain mesure 9 m de large sur 18 m de long. Sur notre moitié, l’origine est à gauche du filet. L’axe x va vers la droite et l’axe y descend vers notre ligne de fond. Les deux valeurs sont comprises entre 0 et 9 m. Sur la moitié adverse, x garde le même sens à l’écran et y augmente vers le haut.

La fonction `toSvg` utilise 100 unités SVG par mètre. Le filet est à 900 unités sur l’axe vertical. Par exemple, `toSvg({ x: 4.5, y: 3 })` renvoie `{ x: 450, y: 1200 }`. Avec le second argument `'away'`, le même point donne `{ x: 450, y: 600 }`. Le `viewBox` inclut les marges autour du terrain et conserve l’échelle lors du redimensionnement.

[screenToCourt](src/ui/coordinates.js) lit l’inverse de `getScreenCTM()` à chaque sélection. Le redimensionnement, l’orientation et le plein écran peuvent modifier la matrice. Une sortie conserve les mètres hors limites. La convention de [zoneAt](src/core/spatial.js) utilise les colonnes de 3 m et deux rangées par camp. À x = 3 ou 6 m, la colonne de droite est retenue. À y = 3 m, la zone profonde est retenue. Les lignes extérieures appartiennent au terrain.

| Vue de haut en bas | Gauche | Centre | Droite |
| --- | --- | --- | --- |
| Fond adverse | 1 | 6 | 5 |
| Filet adverse | 2 | 3 | 4 |
| Notre filet | 4 | 3 | 2 |
| Notre fond | 5 | 6 | 1 |

Ces numéros décrivent l’endroit observé. Le poste rotationnel provient séparément de la composition. Les modes `SELECT_ACTOR`, `SELECT_RECIPIENT`, `SELECT_BLOCKERS`, `SELECT_ORIGIN`, `SELECT_DESTINATION`, `SELECT_OBSERVED_POSITION` sont complétés par des modes dédiés à la chute et aux contacts réels. `VIEW_ONLY` désactive la sélection. Un joueur suggéré reste distinct de l’auteur confirmé. Un simple affichage ne crée aucun événement exportable.

Pour la vue Rotation, les coordonnées physiques sont définies par poste dans `positions` de `data/demo.js`. L’interface les associe aux joueurs visibles lors du rendu. Le composant `drawCourt` reçoit les joueurs et les styles de rôle, puis renvoie les marqueurs interactifs. Il ne décide ni de la composition ni des placements. Les pointillés sont des repères graphiques de zones.

### Format de réception et d’attaque

Le JSON version 1 regroupe `rotations.P1` à `rotations.P6`. Le moteur `formation(court, phase, book)` reçoit les six entrées de `onCourt`, la phase et la configuration. Les positions sont en mètres. Les numéros, les identifiants et les postes proviennent uniquement du match.

| Champ par rotation | Utilisation |
| --- | --- |
| `positions` | Coordonnées de chaque rôle à la frappe, libéro inclus |
| `receivers`, `fallback` | Trois rôles et alternative sans libéro |
| `zones` | Liste ordonnée de sommets par réceptionneur |
| `setterTarget`, `movements` | Destination du passeur et destinations des autres joueurs après le service |
| `attack` | Position offensive par rôle après réception |

Le déplacement est projeté du point de départ vers la destination. Le glisser-déposer utilise la matrice inverse du SVG puis `fromSvg` pour retrouver des mètres indépendants de la taille d’affichage.

### Format de défense et observations

Dans le JSON version 1, chaque entrée telle que `rotations.P1.OUTSIDE_4` contient la variante choisie dans `variant` et les quatre plans dans `variants`. Chaque plan précise les coordonnées en mètres (`positions`), les polygones (`zones`), les missions (`duties`), les contreurs (`blockers`, `blockerCount`) et les avants qui décrochent (`droppers`). Les missions couvrent le contre, la ligne, la diagonale, les ballons courts, les feintes et le fond du terrain.

`defenseFormation(court, type, book, override)` associe chaque joueur à sa famille de rôle (`OUTSIDE`, `MIDDLE`, `OTHER` pour le passeur ou le pointu) et à sa ligne (`FRONT` ou `BACK`). Le libéro reprend la mission de l’arrière remplacé. Les coordonnées restent indépendantes de l’ordre de service.

Dans l’échange, une entrée `opponentAttack` contient `attackType`, `landingZone` (1 à 6 ou `null`) et `touchedBy` (identifiant du joueur ou `null`). Modifier un plan ne réécrit aucune observation.

### Faire évoluer le projet

- **Séparer calcul et affichage.** L’interface transmet les saisies au module d’échange et affiche l’état obtenu. Les calculs de match, de tactique et de statistiques doivent rester testables sans navigateur ni stockage.
- **Isoler les données.** Les modules de stockage gèrent la persistance. Tout changement du format d’archive doit prévoir la compatibilité des sauvegardes et ses tests. Le dossier `data/` ne sert pas de sauvegarde automatique.
- **Expliciter les règles.** Toute règle sportive ou tactique non définie devra être configurable. Décrire les structures avec JSDoc et tester chaque nouvelle logique métier.
- **Publier uniquement les ressources nécessaires.** Ajouter chaque nouveau module ou fichier à charger dans le navigateur à la table `assets` de `server.js`, avec son type MIME. Les autres fichiers restent inaccessibles via HTTP.

Les objectifs détaillés et les consignes pour chaque étape figurent dans [AGENTS.md](AGENTS.md).

# Administration

## Qui est admin

- **Flag en base**, positionné manuellement (toi au lancement).
- Pas de système de rôles Discord pour l'instant. Envisageable plus tard, via les rôles d'un serveur Discord.

## Interface admin

- **Route `/admin`** dans la même app Nuxt 3, protégée par le flag admin.
- Pas d'app séparée.

## Whitelist Discord

- Seuls les **Discord IDs whitelistés en base** peuvent s'inscrire.
- L'admin liste les Discord IDs autorisés et en ajoute, depuis l'onglet Joueurs de `/admin` (la whitelist et les joueurs y forment un seul tableau) ou directement en base.
- **L'ajout porte l'équipe d'arrivée, obligatoire** : c'est là que l'appartenance se décide, et le compte la reprend à sa première connexion. Le formulaire ne présélectionne aucune équipe, et refuse l'ajout tant qu'aucune n'est choisie. Elle se change ensuite depuis la fiche joueur. Voir [`equipes.md`](./equipes.md).
- **Le retrait ferme la porte tout de suite**, session en cours comprise : un joueur désinvité n'est plus servi dès la requête suivante, sans attendre l'expiration de son cookie. Un admin ne peut pas se retirer lui-même — il se verrouillerait dehors : le serveur refuse, et « Retirer de la whitelist » est grisé dans le menu de sa propre ligne.
- Le retrait ne touche pas à la partie : compte, étage, vies, Pool Échecs et succès restent en place, et ré-inviter l'ID rouvre l'accès sur la partie telle qu'elle était.
- Pas de whitelist → pas d'inscription possible.
- Voir [`anti-triche.md`](./anti-triche.md).

## File de contestation

- **Vue minimale** : pour chaque contestation, la réponse du joueur face aux réponses acceptées de la question.
- **Actions** : accepter ou rejeter.
- Accepter ajoute la réponse aux réponses acceptées pour tous les joueurs, corrige le verdict du joueur, sort la question de son Pool Échecs et lui rend une vie. Voir [`validation.md`](./validation.md) pour le détail des effets selon le moment.
- Les réponses vides n'arrivent jamais dans la file : elles ne sont pas contestables.
- **Deux sections** dans l'onglet Contestations : « À traiter », la file, puis **« Historique »** dessous : les verdicts rendus, le plus récent en tête, **paginés par 20** — la question, le joueur, sa réponse, la réponse attendue (affichée), le verdict (acceptée ou refusée) et sa date. Les joueurs test n'y entrent pas plus que dans la file.
- **Un verdict rendu survit à sa question** : la contestation garde une copie de l'énoncé, de la réponse affichée et de la réponse du joueur, prise à l'ouverture. Supprimer la question ou réimporter le deck la laisse à l'historique (et sur le poster du joueur s'il ne l'a pas encore lu). Une contestation encore en attente, elle, part avec sa question : il n'y a plus rien à arbitrer. Seules la remise à zéro du joueur et la suppression de son compte effacent ses verdicts.

## Notification des contestations

- **Dashboard à la connexion** : l'admin voit les contestations en attente sur `/admin`.
- Pas de webhook ni d'email pour l'instant. Un webhook Discord reste envisageable, il n'est pas requis.

## Gestion des joueurs

- **Tableau des joueurs** : une ligne par Discord ID, whitelist et comptes fusionnés — l'invité pas encore venu (« Pas encore connecté »), le joueur, et le compte retiré de la whitelist dont la partie reste (« Hors whitelist »). Chaque ligne porte l'avatar Discord, le pseudo, le nom d'aventurier s'il s'est nommé, l'équipe, l'étage et sa progression dedans (`4/8`), la phase et le délai restant s'il attend, et le dernier jour joué. Le bouton « Inviter un joueur » ouvre une modale : Discord ID et équipe. Un clic sur la ligne d'un joueur la déplie : les icônes des Objets de son sac, puis la clé du boss de son étage s'il l'a (posée ou non — elle vit hors du sac, en `boss_keys`), comme l'Inventaire, ses sorts en poche avec leur nombre d'exemplaires, et ses coffres : ouverts sur questions loot passées (`3 / 5`). Ces deux compteurs sont portés par le joueur depuis le 12/11/2026, à zéro avant : le passé ne se reconstitue pas, le seuil de coffres a changé et une contestation acceptée rend juste une question sans rendre son coffre. Les gestes vivent dans un menu « ⋯ » en fin de ligne. Un clic sur l'en-tête Joueur, Équipe, Étage ou Dernier jeu trie le tableau, un second inverse le sens ; les lignes sans valeur restent en bas. Sur mobile, ces colonnes passent en seconde ligne sous le pseudo, et le tableau reste trié par étage.
- **Joueurs actifs** : au-dessus des fiches, le nombre de joueurs qui ont un **jour joué** aujourd'hui, et sur les 7 derniers jours. Se lit sur `lastPlayedDay`, au jour du jeu : un joueur qui ouvre le site sans répondre n'y compte pas.
- **Lecture sans effet** : ouvrir l'onglet ne fait avancer aucune partie — ni réservation résolue, ni attente clôturée.
- **L'équipe** du joueur, et de quoi la changer : les deux équipes, ou aucune. L'assignation est manuelle, rien ne l'attribue tout seul. Voir [`equipes.md`](./equipes.md).
- **Quatre gestes**, plus le changement d'équipe et le retrait de la whitelist, dans le menu de la ligne : *passer l'attente*, *rendre une vie*, *donner une clé*, et *repartir de zéro*. Les deux premiers appliquent exactement ce que le jeu ferait de lui-même — l'attente échue mène au rattrapage (ou à une reprise si le Pool Échecs est trop petit), la vie rendue relance la même tentative. Voir [`mecanique.md`](./mecanique.md) et [`validation.md`](./validation.md).
- **Donner une clé** (`grantKey`) donne au joueur la clé du boss de son étage courant, sans attendre le loot forcé du coffre (#38) — pour tester la porte, ou débloquer un joueur. Grisé s'il l'a déjà : une clé au plus par joueur et par étage. Voir [`boss.md`](./boss.md#obtention-de-la-clé).
- **Repartir de zéro** efface la partie du joueur (étage, vies, sorts en poche, Objets, nom d'aventurier, genre, leçons de Michel, compteurs de coffres, questions vues et ratées, effets, contestations n'y survivent pas) et le remet à l'étage 1, vies pleines, devant l'introduction à rejouer — c'est elle qui redonne le Fromage — même geste que pour un joueur test (voir plus bas), sans le monde scellé qui les sépare : celui-ci touche un vrai compte. Pensé pour un joueur bloqué ou testé en solo, pas pour un usage courant en partie live.
  - Les effets effacés sont ceux qu'il subit **et** les sorts qu'il a lancés sur d'autres joueurs : ceux-là perdent les effets qu'il leur avait posés.
  - Les contestations effacées le sont toutes, en cours comme tranchées : gardée, une contestation tranchée interdirait de recontester une question ratée de nouveau. Les réponses qu'elle a fait accepter restent sur la question.
  - Ses compteurs et ses succès repartent de zéro, vrai joueur comme joueur test : voir [`succes.md`](./succes.md#remise-à-zéro).
  - Le Champignon appétissant s'efface aussi : celui du sac, son délai de repousse et l'intoxication. Il repousse au premier camp, voir [`champignon.md`](./champignon.md#apparition-et-cueillette).
  - Ses clés du boss sont effacées avec le reste.
  - Les pertes de focus restent : ce sont des drapeaux d'administration, pas la partie.
- L'avatar est le hash renvoyé par Discord à la connexion, resynchronisé à chaque login. Faute de hash, l'avatar par défaut du compte.

## Joueurs test

Le PvP ne se teste pas seul : un sort se lance sur quelqu'un, et il faut voir ce
que la cible reçoit. L'admin dispose donc de **joueurs test** — des joueurs
créés depuis l'interface, sans compte Discord derrière, qu'il peut incarner.

- **Autant qu'il en faut**, créés et supprimés depuis un onglet dédié. Supprimer
  un joueur test efface sa partie avec lui.
- **Un monde scellé** : un vrai joueur ne peut jamais cibler ni être ciblé par
  un joueur test, et réciproquement — y compris quand les deux portent la même
  équipe. La relation entre eux n'existe pas. Voir [`equipes.md`](./equipes.md). Les joueurs test n'apparaissent ni dans les
  fiches joueurs, ni dans la file de contestation —
  ces écrans servent à arbitrer de vraies parties. Voir [`bonus.md`](./bonus.md).
- **Ils jouent une vraie partie** : mêmes règles, mêmes phases, mêmes écrans.
  Rien n'est simulé, sans quoi ce qu'on y observe ne prouverait rien.

### Incarnation

Un sélecteur, en haut à gauche et visible du seul admin, dit qui
joue : lui-même, ou l'un des joueurs test. Il est présent sur toutes les pages,
et se teinte pendant l'incarnation — on ne doit jamais se demander de qui on
regarde la partie.

- **Le jeu prend l'admin pour le joueur test** : il n'est plus admin à ses yeux,
  et tout ce qu'il joue est écrit sous l'identité du joueur test. C'est ce qui
  rend le point de vue fidèle.
- **Sauf la maintenance** : un joueur test la passe outre, comme l'admin. La
  fermeture sert à travailler sur la partie sans qu'elle avance sous les mains —
  or c'est justement pendant une maintenance qu'on incarne un joueur test pour
  vérifier ce qu'on vient de changer. La bloquer aussi contredirait l'usage
  qu'elle est censée servir. Voir [`maintenance`](#maintenance).
- **Les pouvoirs d'admin restent au vrai compte** : l'accès à `/admin` et le
  sélecteur ne disparaissent pas, sinon l'incarnation serait sans retour.
- **Réservée aux joueurs test.** Incarner un vrai joueur reviendrait à jouer sa
  partie à sa place — une question servie lui serait comptée, une erreur lui
  coûterait une vie, et il n'en saurait rien. Un vrai joueur bloqué se répare
  par sa fiche joueur, qui existe pour ça.

### Réglages d'un joueur test

Des gestes nommés, jamais des champs bruts : chacun laisse la base dans un état
que le jeu sait produire de lui-même.

- **Mettre dans une équipe**, ou l'en retirer. Sans équipe, deux joueurs test ne
  sont ni alliés ni ennemis : c'est le premier réglage à poser pour éprouver le
  PvP. Voir [`equipes.md`](./equipes.md).
- **Donner un sort**, choisi dans le catalogue.
- **Avancer de N questions**, justes ou fausses — les fausses remplissent le
  Pool Échecs, comme en jeu. C'est ce qui permet d'atteindre une question loot
  ou un palier sans jouer une heure. La journée devient un **jour joué**, comme
  si ces questions avaient été résolues : c'est l'un des critères pour qu'un
  sort puisse le tirer, avec sa première tentative finie (voir
  [`bonus.md`](./bonus.md#tirage-de-la-cible)).
- **Enlever N questions vues**, pour revenir en arrière dans l'étage.
- **Mettre en attente**, et **passer l'attente**.
- **Rendre une vie**, comme pour un vrai joueur.
- **Donner une clé**, comme pour un vrai joueur.
- **Repartir de zéro** : la partie du joueur test est effacée, il retrouve
  l'étage 1 et ses vies pleines.

## Gestion des questions

- **Lire, éditer, supprimer** des questions et leurs réponses acceptées depuis `/admin`, avec filtrage par étage. **Pas de création** : une question entre dans le deck par le script d'import, pas par un formulaire.
- **Pas d'UI d'import en masse** : le chargement du deck se fait via un **script CLI** qui écrit directement en base. Voir [`architecture.md`](./architecture.md).
- **Répartition en étages** : c'est le script d'import qui affecte chaque question à un étage, au hasard. L'admin édite le contenu, pas la structure en 6 étages.

## Réglages du jeu

Vies, timers, taille du rattrapage, seuils, durées d'attente ne sont **pas** administrables depuis l'interface : ils vivent dans le code, en un seul endroit, et se modifient par déploiement. Voir [`mecanique.md`](./mecanique.md#règles-chiffrées).

## Maintenance

Un interrupteur, sous `/admin`, qui **ferme le jeu à tous les joueurs sauf aux
admins**. Il sert à travailler sur la partie — importer un deck, corriger des
données — sans qu'une partie avance sous les mains.

- Les joueurs **se connectent normalement** : rien n'est coupé à l'authentification.
- Ce qui se ferme est la porte qui ouvre la suite : **plus aucune question n'est
  servie**. Ni la suivante en ascension, ni le démarrage d'un rattrapage, ni la
  première question d'un nouvel étage.
- **Ce qui est commencé se finit.** Un joueur qui tient une question la répond, lit
  son verdict et ouvre son coffre : couper là lui volerait une réponse qu'il a
  payée d'un timer, et la bonne réponse ne doit jamais être escamotée (voir
  [`ecrans.md`](./ecrans.md#ascent--verdict)). C'est au clic suivant que la
  maintenance apparaît.
- Tous les autres — en attente, en rattrapage prêt à démarrer, ou n'ayant jamais
  commencé — voient l'écran de maintenance dès leur arrivée.
- **Les attentes ne sont pas suspendues.** Le délai continue de courir pendant la
  maintenance ; il s'achève, simplement le joueur ne peut rien en faire tant que le
  jeu est fermé. Suspendre demanderait de décaler chaque échéance à la réouverture,
  et de décider ce qu'on fait de celles déjà échues — pour un gain nul, l'attente
  étant faite pour s'écouler sans le joueur.
- L'admin, lui, joue normalement : c'est tout l'intérêt de l'interrupteur. Un
  joueur test aussi, incarné ou non : voir [`Incarnation`](#incarnation).

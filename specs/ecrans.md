# Écrans

## Principes

- **Ni barre, ni menu.** Rien n'est permanent à l'écran : pas de barre d'icônes, pas de bandeau, pas de menu déroulant. Chaque écran porte les seules actions qui ont un sens à cet endroit. L'administration ne s'atteint que par son adresse. Seul le sélecteur d'incarnation, visible du seul admin, reste sur toutes les pages (voir [`admin.md`](./admin.md#incarnation)).
- **Le jeu est la page d'accueil.** `/` est la partie : c'est là qu'on atterrit en se connectant, là qu'on retombe en rechargeant, et il n'existe pas de vestibule devant. Hors ascension, on y trouve le **camp**, d'où l'on part ; en pleine ascension, l'écran en cours — question, verdict, coffre. Rien à traverser pour jouer. Seule exception : l'**écran de chargement** (voir [`spec.md`](./spec.md#glossaire)), au premier affichage du jeu ou de l'introduction dans un onglet. Il attend que les images du jeu soient téléchargées, au plus 10 s, pour que les animations d'entrée — le cadre de jeu qui tombe, le Grimoire qui monte — ne se jouent pas sur une case vide.
- **Une seule route de jeu.** Tout ce qui se joue — question, verdict, attente, rattrapage, palier, porte de boss, combat de boss, fin — vit sur cette page, qui affiche la phase renvoyée par le serveur. Le joueur ne choisit jamais son écran et ne peut pas en atteindre un par l'URL.
- **Étage et vies ne s'affichent que pendant le jeu**, là où ils bougent. Nulle part ailleurs.
- **Pendant une question, aucune action à part répondre.** Pas de lien, pas de sortie : rien à surveiller — en ascension, en rattrapage, comme pendant une épreuve de combat de boss. C'est la frontière que le jeu connaît déjà, celle de la perte de focus : pendant une question, partir soumettrait la réponse en l'état.
- **Une attente montre la forme de ce qui arrive**, pas le mot « chargement » : les fiches joueurs et les questions gardent leur silhouette pendant la lecture, donc rien ne saute quand elle revient. Une relecture qui suit une action, elle, laisse la liste en place — c'est le bouton cliqué qui porte le loader, à la place de son libellé et sans changer de largeur. Exception nommée : les deux gestes d'une question, **Valider** et **Suivante**, en ascension comme en rattrapage. L'aller-retour avec le serveur y prend un tiers de seconde, à chaque question : un écran figé pendant ce temps se lit comme du lag. L'attente devient donc un moment du jeu. Sur Valider, le contenu de la carte pâlit et remonte vers le médaillon, qui tremble jusqu'au verdict, et le cadre entier monte un peu avec lui puis retombe quand le verdict arrive ; l'animation dure au moins 0,3 s, ce qui ne coûte rien au joueur puisque sa réponse est déjà partie. Sur Suivante, le verdict glisse et s'efface, et la question s'affiche dès qu'elle arrive, sans durée minimale : son chrono court déjà côté serveur. Le bouton cliqué porte aussi son loader, dès le clic. Si l'envoi échoue, la carte revient à l'état d'avant le clic. Avec « réduire les animations », il ne reste que le loader, sans durée minimale. Exception nommée : l'**écran de chargement**, qui dit « Chargement » parce qu'il attend des fichiers, pas une lecture de données — il n'a pas de silhouette à montrer.
- **Un objet obtenu se montre pour lui seul** : l'**apparition d'objet**. Un voile éteint l'écran, l'objet jaillit au centre dans un halo de rayons qui tourne, et son titre se révèle au-dessus, mis en page comme le nom d'un boss mais en jaune plein sur une ombre noire nette : « Obtenu », et le nom de l'objet à la ligne. Un simple lien **OK** la referme ; rien ne se ferme tout seul. Elle sert au sort sorti du coffre et au Fromage que L'Inconnu tend à la fin de l'introduction, dont le OK fait entrer dans la Tour.
- **Un déblocage de Succès s'annonce par un toast**, et c'est la seule chose du jeu qui flotte par-dessus un écran. Il passe seul, sans rien demander : un succès n'appelle aucune décision, donc il ne doit rien interrompre. Il s'efface **de lui-même** au bout de quelques secondes et ne se ferme pas à la main : un bouton pour le congédier serait exactement la décision qu'un succès n'appelle pas. C'est un ruban aux couleurs de la guilde du joueur (bleu des Méridiens, rouge des Fauteuillistes ; bleu sans équipe), collé au bord droit en haut de l'écran : il entre par la droite, dépasse, revient et se pose avec un rebond, puis repart par la droite — son bout coupé reste toujours hors de l'écran. Il porte l'image du succès, son nom en gras et, dessous, ce qu'il a fallu faire. Il ne recouvre jamais le sélecteur d'incarnation de l'admin, en haut à gauche — ni au regard, ni au clic. Il apparaît au déblocage quand le joueur en est l'auteur ; un succès débloqué sans lui s'annonce à son prochain retour au camp (voir [Nouvelles](#nouvelles)). Voir [`succes.md`](./succes.md#affichage).
- **Le camp ouvre des boîtes, pas des pages** (les **boîtes du camp**). Le Grimoire, le Volumen, les Haut-faits et l'Inventaire s'ouvrent par-dessus lui, et là seulement, où aucun chrono ne tourne et où il n'y a donc rien à détourner. Ils n'ont pas d'URL : seuls les objets du camp les ouvrent — le grimoire, le parchemin, la bannière, le sac. La page de jeu reste la seule route de jeu.

## Liste des écrans

| Écran | Accès | Ouvert sans compte |
|---|---|---|
| Connexion | `/login` | oui |
| Accès refusé | `/refus` | oui |
| Introduction | `/intro` — imposée tant qu'elle n'est pas finie, fermée ensuite (sauf à un admin). L'Inconnu y lit la guilde du joueur une fois son nom et son genre dits, avant ses questions (voir [`lore.md`](./lore.md#linconnu)) | non |
| Jeu | `/` — 8 phases, page d'accueil (7 aujourd'hui : `bossDoor` n'est pas encore implémentée, la porte se lit sur `floorEnd`) | non |
| Grimoire (les Sorts) | boîte sur le camp, sans URL — par le grimoire du camp | non |
| Haut-faits (les Succès) | boîte sur le camp, sans URL — avec une équipe, par la bannière du camp | non |
| Volumen (les questions vues) | boîte sur le camp, sans URL — par le parchemin du camp | non |
| Inventaire (les Objets) | boîte sur le camp, sans URL — par le sac | non |
| Dashboard admin | `/admin` — par son adresse seulement | non, réservé admin |
| File de contestation | `/admin` | non, réservé admin |
| Questions | `/admin` | non, réservé admin |
| Whitelist | `/admin` | non, réservé admin |

Toute page non listée comme ouverte redirige vers la connexion.

Sur une fenêtre au format mobile, aucune de ces pages ne s'affiche : le [mur mobile](#mur-mobile) les remplace toutes, sauf les écrans d'administration.

**Une URL inconnue ne montre pas d'erreur** : elle ramène au jeu. Il n'y a pas d'écran 404 — se tromper d'adresse renvoie là où l'on joue, et un visiteur non connecté y trouve la connexion comme partout ailleurs.

## Connexion et accès refusé

- **Connexion** : sur les nuages de l'ascension, le logo du jeu tombe du haut de la fenêtre, rebondit puis flotte, un reflet le traverse et ses gemmes scintillent. Dessous, un seul bouton, « Connexion » (le médaillon de « Valider »), qui part vers Discord : l'accès se fait sur invitation. Un joueur déjà connecté est renvoyé vers le jeu.
- **Accès refusé** : le compte Discord n'est pas sur la whitelist, aucun compte n'a été créé, il faut demander l'accès à l'administrateur. Un retour vers la connexion.

## Jeu

Une page, sept phases. Le serveur décide, la page affiche.

### Camp au repos

L'ascension **au repos** (voir [`spec.md`](./spec.md#glossaire)) s'affiche au camp, et non sur une carte de départ : c'est là qu'arrive le joueur qui sort de l'introduction, et celui qui revient d'une attente échue sans rattrapage possible. Le camp est le même que pendant l'attente, sans délai à afficher : la bannière du poster reste vide, son parchemin dit « Bienvenue au camp de base », la corde est déroulée, et un clic sur elle ou sur le bouton « Commencer » du poster tire la première question. Objets et Sorts s'y ouvrent comme pendant l'attente.

**Les objets du camp apparaissent avec leur contenu**, puis restent :

| Objet | Apparaît |
|---|---|
| La corde (Ascension) | toujours |
| Le sac (Inventaire) | toujours |
| Le Champignon appétissant | quand il pousse, voir [`champignon.md`](./champignon.md) |
| La bannière (Haut-faits) | toujours, pour un joueur qui a une équipe |
| Le parchemin (Volumen) | dès la première question vue — en pratique, au retour de la première chute |
| Le grimoire (Sorts) | dès le premier sort obtenu, même une fois tous lancés |

### `ascent` — question

Étage et vies, l'énoncé, un champ de réponse libre, et le **compte à rebours**. Le décompte n'est qu'un affichage de l'échéance fixée par le serveur ; le modifier ne change rien à l'arbitrage.

Les **vies** se comptent en cœurs : trois d'ordinaire, autant que la tentative en compte au-delà (Vitalité), **cinq au plus**. Ils rapetissent à quatre ; à cinq, ils passent sur deux lignes en quinconce, trois puis deux.

Une **icône par effet actif**, sur les questions concernées. Un joueur dont le timer démarre à 30 s trois jours après avoir lu l'avertissement doit pouvoir comprendre pourquoi plutôt que de croire à un bug. C'est un état, comme les vies — pas une action.

Un **indicateur de question loot** avant de répondre, quand le passage en est une.

Aucune autre action que répondre.

**Entrée envoie la réponse, puis enchaîne.** Sur le verdict, le palier, la fin de rattrapage, la même touche passe à la suite : on joue au clavier sans en sortir. Elle est rendue à l'élément qui a le focus quand il en fait déjà quelque chose — un champ de saisie, un bouton, un lien —, sinon un seul appui déclencherait deux choses. **Une réponse vide se confirme** : le premier envoi d'un champ vide ou blanc, à Entrée comme au clic sur Valider, ne part pas ; la carte dit « Réponse vide. Appuie encore sur Entrée pour l'envoyer quand même. » (ou « Clique encore sur Valider »), et le second geste, quel qu'il soit, l'envoie. Une réponse vide coûte une vie, et Entrée vient de passer le verdict : un double appui un peu rapide grillerait la question qui s'affiche. Taper dans le champ efface l'avertissement. La fin du chrono et le départ de la page envoient sans demander.

Intoxiqué, le joueur a aussi l'**icône d'intoxication**, et son champ de réponse a le clavier décalé. Voir [`champignon.md`](./champignon.md#lascension-intoxiquée).

### `ascent` — verdict

Après résolution, l'écran montre le résultat : juste ou faux, la **réponse affichée** de la question, la réponse saisie par le joueur, et la vie perdue le cas échéant.

Sur une question loot réussie, un **coffre** est annoncé. « Suivant » mène à l'écran du coffre, que le joueur doit ouvrir par un clic distinct avant de pouvoir continuer. Son résultat, sort obtenu ou Mimic, s'affiche sur cet écran. Un sort obtenu se montre d'abord pour lui seul, en **apparition d'objet** (voir [Principes](#principes)), puis reste au-dessus du coffre ouvert. Rien ne force l'ouverture : le joueur qui ne clique jamais reste là, et ne joue plus.

Deux actions : **contester** cette question, et passer à la suivante. Cet écran n'est pas chronométré.

Le verdict est conservé par le serveur : recharger, ou revenir depuis un autre appareil, le retrouve intact. La bonne réponse ne peut pas être escamotée par un rafraîchissement.

### `cooldown` — attente

- Le **temps restant** avant reprise ou rattrapage.
- L'accès au **Volumen**, par le parchemin du camp : c'est là que se relisent les erreurs, et que se contestent celles qui peuvent l'être. Voir [Volumen](#volumen).
- Le **récapitulatif des effets** qui attendent la prochaine tentative — positifs et négatifs, chacun avec le nom de son lanceur au survol — et ceux qui frappent l'attente elle-même (Répit, Indulgence et Purge agissent dès le lancer). Le joueur a tout lu avant de reprendre. Chaque sort s'écrit en toutes lettres et ouvre son infobulle, voir [`bonus.md`](./bonus.md#linfobulle-dun-sort).
- Les **nouvelles** : ce qui est arrivé au joueur sans lui, sous les effets. Voir [Nouvelles](#nouvelles).
- L'accès au **Grimoire**, par le grimoire du camp.
- Le **camp** lui-même, posé sur le décor : la corde (« Ascension »), roulée pendant l'attente, déroulée quand elle est échue — un clic lance alors la suite, comme le bouton « Commencer » ; la bannière de la guilde du joueur, qui mène aux Haut-faits (pas de bannière sans équipe, voir [`equipes.md`](./equipes.md)) ; le parchemin du Volumen ; le grimoire ; le sac de l'Inventaire. Chaque objet dit son nom au survol, sauf le Champignon appétissant, qui se tait, et n'est là qu'une fois apparu (voir [Camp au repos](#camp-au-repos)).

- Le **Champignon appétissant**, posé sur le décor quand il pousse, et que le sac permet de manger : voir [`champignon.md`](./champignon.md).

### `recovery` — rattrapage

Même présentation que l'ascension : une question à la fois, un champ libre, un compte à rebours, puis un verdict avec la bonne réponse. Le rattrapage s'arrête dès que le verdict est scellé — quota atteint (succès) ou quota mathématiquement impossible (échec).

Le verdict du rattrapage s'annonce sur l'écran de la question qui le scelle : « Rattrapage réussi » + bouton « Reprendre » qui enchaîne sur l'ascension, ou « Rattrapage raté » + bouton « Terminer » qui enchaîne sur l'attente.

Deux écarts assumés avec l'ascension, que l'illustration du camp impose. Le parchemin ne dessine pas de rubans : **ni étage, ni vies** sur cet écran — l'étage ne bouge pas d'un rattrapage à l'autre, les vies y valent zéro d'un bout à l'autre, et c'est le message de reprise qui annonce leur retour. À leur place, **le décompte du tirage** — « Question n/total · x réponses justes sur y requises » — affiché **sur la question seulement** : le verdict, lui, dit déjà ce qu'il advient.

### `floorEnd` — palier

L'étage est terminé. Le verdict de la dernière question s'y lit — c'est cet écran qui suit la question, l'étage n'ayant plus rien à servir — puis une action pour continuer vers la porte du boss. Version sobre ; le reste du contenu est encore à spécifier.

> **En attendant `bossDoor` (#137)** : « Suivant » quitte le verdict et montre la porte, déverrouillée pour tous, à ouvrir à chaque arrivée ; « Entrer » joue l'introduction, puis ouvre le combat. Les deux sections suivantes décrivent la cible.

### `bossDoor` — porte du boss

Des champs distinguent les trois écrans, pas des phases (voir [`boss.md`](./boss.md#porte-à-clé)) :

L'illustration de la porte de l'étage couvre l'écran, son nom en grand en haut. Le décor laisse l'arche transparente : derrière, un fond uni (couleur de la porte au catalogue), où se glissera ce qui suit la porte. Ses deux battants couvrent l'arche, image à part du décor. Chaque battant porte sa serrure ; la clé posée paraît dans celle du premier, l'autre reste vide. Le nom des poseurs n'est pas encore affiché à l'écran (choix de design) ; l'état de jeu le sert déjà (`keyHolders`).

- **Porte verrouillée** (aucune clé posée côté équipe) : une fenêtre de dialogue en bas, au gabarit de la boîte de dialogue (bordure `#051C26`, fond `#CFF`, texte `#2579A6`). Le joueur y pense tout haut : sa remarque dit s'il peut poser sa clé (« Mmmh, cette porte est verrouillée… »). Dessous, les gestes possibles, comme les choix d'une réplique : « Utiliser la clé de la Lune » (le nom de la clé suit celui de la porte) si le joueur en a une, puis « Redescendre au camp ».
- **Porte déverrouillée** : la même fenêtre, une autre remarque (« La clé est dans sa serrure… », ou sans équipe « Aucune serrure ne retient cette porte… ») et un seul choix, « Ouvrir ». Pas de « Redescendre au camp ». Au clic, la clé tourne d'un quart de tour vers le bord de son battant, puis les battants pivotent vers le joueur, clé comprise, chacun sur son bord extérieur, et s'effacent avant la fin du mouvement (leur verso est sombre, pas le recto). Un joueur sans équipe arrive directement sur cette version. « Réduire les animations » : les battants passent ouverts d'un coup.
- **Porte ouverte** (par ce joueur) : battants effacés, l'arche libre, la même fenêtre avec un seul choix, « Entrer » (« La porte est ouverte. Je ne sais pas ce qui m'attend là-dedans… »). Au clic sur « Ouvrir », la fenêtre s'efface ; celle de « Entrer » paraît en fondu une fois les battants disparus. Au clic sur « Entrer », elle s'efface et l'écran plonge lentement dans l'arche jusqu'à n'être plus que son fond uni ; le combat s'engage alors. « Réduire les animations » : pas de plongée, le combat s'engage tout de suite.

- **Porte scellée** : la fenêtre de la porte verrouillée, sans « Utiliser la clé », même pour qui en a une : la remarque dit que la porte est scellée, et le seul choix est « Redescendre au camp ». Voir [`boss.md`](./boss.md#porte-scellée).

Les cas d'arrivée, l'attente au camp et « Remonter » : voir [`boss.md`](./boss.md#arriver-devant-la-porte).

Introduction du boss (apparition, nom, dialogue) jouée ici, une seule fois par boss.

### Camp en attente de porte

Le camp habituel, avec l'état de la porte, nommée : « La Porte de la Lune attend toujours sa clé. », puis « La Porte de la Lune est déverrouillée, tu peux maintenant l'ouvrir. ». Le nom de qui l'a posée n'est pas encore affiché, comme sur la porte (voir [`boss.md`](./boss.md#poser-la-clé)). Un bouton « Remonter », actif seulement porte déverrouillée. Après une défaite, l'attente se passe ici, et le poster dit « Reviens … pour remonter à la porte. ». Il relit l'état environ toutes les 30 s. Voir [`boss.md`](./boss.md#attendre-au-camp).

### `bossFight` — combat de boss

PV du boss, vies du joueur, l'épreuve en cours — format propre à chaque boss, hors périmètre de ce document. Une épreuve juste anime la barre de vie du boss (elle perd un PV et le boss vibre) ; une épreuve fausse retire une vie sans animation particulière pour l'instant.

Le combat se joue dans l'arène (`bossArena`) : la figure du boss, le joueur, leurs barres de vie, et l'épreuve au milieu — pour Julien, un drapeau, sa saisie et son chrono de 30 s, puis le verdict et la réponse affichée. « Suivant » sert l'épreuve suivante.

À l'étage 2, l'épreuve est une manche du duel : au milieu, le chrono de 15 s, le dernier élément du boss et la saisie ; « Le boss réfléchit… » pendant ses 2 s, où rien ne s'envoie. Quand il suit un schéma, il le dit dans sa fenêtre, au-dessus de lui. À droite, les éléments déjà dits : rien au 1er combat, les 10 derniers au 2e, le tableau périodique au 3e, chacun à la couleur de qui l'a dit. La manche finie dit pourquoi, puis « Suivant ». Voir [`boss-etage2-elements.md`](./boss-etage2-elements.md).

Le combat s'arrête au boss à 0 PV (victoire) ou au joueur à 0 vie (défaite). La victoire s'annonce sur le verdict de l'épreuve qui l'emporte, puis, sans clic, la nuit monte en fondu sur l'arène : c'est l'**outro de victoire**, solennelle : « Gardien vaincu » en petit et « VICTOIRE » en grand titre or, révélés lentement, le boss bras dans le dos, en colère, au bas de l'écran, puis sa réplique dans sa fenêtre (« Je m'incline, tu peux continuer ton ascension. Mais ne te fais pas d'illusions, ce n'était qu'un échauffement... »), qu'un clic sur elle enchaîne. Le passage automatique a la même nuit, sans titre : le boss bras dans le dos, sérieux, sa réplique dans sa fenêtre (« Ta persévérance force le respect, je veux voir jusqu'où elle te mènera... Je te laisse monter plus haut. »), et **Continuer**. Ce geste montre la relique du boss sur l'écran d'objet obtenu, dont l'OK franchit le palier — au dernier étage, la fin de partie. La défaite mène à l'**outro de défaite** : « DÉFAITE » en grand titre rouge, comme le nom du boss à l'introduction, le boss au milieu qui rit, sa réplique dans sa fenêtre (« Tu n'es pas encore au niveau, reviens dans quelques heures si tu l'oses. »), et « Redescendre » vers le camp en attente. Une page rechargée pendant l'attente va droit au camp. Un combat relancé après échec va direct au combat, sans rejouer l'introduction (pas encore : #39). Voir [`boss.md`](./boss.md).

Intoxiqué, le joueur retrouve sur l'épreuve l'icône d'intoxication et le clavier décalé, comme à la question. Voir [`champignon.md`](./champignon.md#lascension-intoxiquée).

### `gameOver` — fin de partie

Message de félicitations, précédé du verdict de la dernière question. Phase terminale, sans classement : plus rien n'avance.

## Leçons de Michel

Michel, la souris du camp (voir [`lore.md`](./lore.md#michel)), explique l'interface au moment où le joueur la découvre. Une **leçon** se joue une fois, ne se passe pas, et chaque réplique avance au clic, à Entrée ou aux flèches bas et droite. Sa forme : le buste de Michel monte du coin bas-droit de l'écran, au camp comme ailleurs, et une **bulle** sort de lui ; ce dont il parle **s'éclaire** et le reste s'assombrit ; quand il demande un geste, seul ce qu'il montre se clique. Quand une boîte du camp est ouverte (l'Inventaire, à la leçon du camp), il parle depuis la boîte. Hors leçon, il n'est pas à l'écran, et une leçon vue ne se revoit pas.

Chaque leçon jouée d'elle-même s'ouvre sur la même entrée, comique de répétition : Michel se fait attendre (2 s, le camp ne répond pas), puis une bulle seule, qui éclot en tremblant comme un cri, l'annonce (« HÉ ! ») — le camp s'assombrit dès ce cri — avant qu'il ne surgisse.

La leçon du camp est datée au clic sur l'au revoir de Michel, qui lance l'ascension. Rechargée avant, elle reprend au début tant que le Fromage est dans le sac, juste après le don sinon. Les autres sont datées au clic sur leur dernière réplique ; rechargées avant, elles reprennent au début.

Les textes sont à écrire ; seul leur contenu est fixé ici.

| Leçon | Quand | Ce que Michel montre |
|---|---|---|
| **Camp** | première arrivée au camp, à la sortie de l'introduction | Après l'entrée, il surgit attiré par l'odeur (« Je sens du fromage, non ?? »). 1. Le camp : c'est là qu'on revient entre deux tentatives, quand les vies tombent à zéro. 2. Le sac : l'ouvrir ; dans l'Inventaire, ce qu'il contient (les Objets, dont certains s'utilisent), puis choisir le Fromage et le lui donner. 3. La guilde du joueur, qu'il nomme ; ouvrir la bannière, ce que montrent les Haut-faits — tous secrets, à découvrir —, la refermer (sautée sans équipe, ce qui n'arrive qu'à l'admin et aux joueurs test). 4. La corde : un clic, et Michel dit au revoir ; un clic sur sa bulle lance l'ascension. 5. La **question d'essai** : les rubans (étage, vies, série), un mot des bonus et malus, sans détail, et le chrono, figé tant qu'il parle. 6. Son verdict, comme un vrai : « Contester » sur un verdict faux (visible, sans effet sur cette question), et ce qu'une erreur coûte. « Suivant » tire la première vraie question. |
| **Chute** | premier retour au camp après la dernière vie, tant que le rattrapage n'a pas commencé (l'attente, puis le rattrapage avant « Commencer ») | 1. L'attente et son délai : la bannière du poster, seule éclairée. 2. Le parchemin du Volumen, qui vient d'apparaître : l'ouvrir ; il garde toutes les questions vues, les erreurs dans « À revoir » ; le refermer. 3. Au revoir : on se revoit l'attente finie, pour la suite. |
| **Rattrapage** | la première attente échue, au camp, avant que « Commencer » n'apparaisse — juste après la leçon de la chute si le joueur n'est revenu qu'après l'échéance. « Commencer » reste caché tant qu'elle n'est pas vue | Le rattrapage qui suit, avec ses chiffres lus dans les règles jouées, Indulgence comprise : combien de questions tirées d'« À revoir », combien de bonnes réponses exigées. À sa première question, le décompte « Question n/total · x réponses justes sur y requises » (pas encore implémenté). |
| **Grimoire** | première visite du camp après le premier sort obtenu — après la chute ou le rattrapage s'ils sont dus, jamais en même temps | Le premier sort est toujours Vitalité (voir [`bonus.md`](./bonus.md#coffre-et-mimic)). 1. Le grimoire, qui vient d'apparaître : l'ouvrir. Dans le Grimoire, qui se regarde sans se toucher sauf ce que Michel demande : 2. la page de gauche, qui montre ses sorts — il en reste à découvrir —, et Vitalité à y choisir ; 3. les deux faces de chaque sort, magie blanche et magie noire, selon sur qui on le lance (blanche sur soi ou un allié, noire sur un ennemi ; sans équipe, la blanche seule) ; 4. « Sur moi », pour la lancer sur soi ; 5. ce qu'elle fait : une vie de plus à la prochaine tentative ; 6. le lancer sur un allié ou un ennemi, tiré au hasard (sauté sans équipe) ; 7. le refermer. 8. Au revoir, au camp. Vitalité plus en poche ou déjà un sort lancé, Michel ouvre Vitalité lui-même et explique sans faire lancer ; « Sur moi » éteint, la leçon passe le lancer sans lui. |
| **Plume** | première visite du camp avec la Plume de copiste au sac (voir [`bonus.md`](./bonus.md#coffre-et-mimic)) — après le Grimoire s'il est dû, jamais en même temps | Courte, rien à faire que l'ouvrir et la refermer. 1. Le parchemin du Volumen : l'ouvrir. Dans le Volumen, qui s'ouvre sur « Toutes » : 2. la **recherche** et le filtre de catégorie, qui pulsent — taper, choisir, cliquer la loupe ; 3. la **copie** : une question s'ouvre à droite, et un clic sur son énoncé ou sa réponse la copie, « pour ton Anki ». 4. Le refermer. 5. Au revoir. |
| **Champignon** | premier clic sur Manger, le bouton du Champignon appétissant (voir [`champignon.md`](./champignon.md#leçon-de-michel)) | Michel surgit aussitôt dans le sac (« HÉ ! »), met en garde et demande au joueur s'il est sûr. Oui, il le mange, le sac se ferme, Michel se tait sans bouger pendant les 2 secondes où l'intoxication monte, puis enchaîne sur son commentaire ; Non, il reste au sac. Datée dans les deux cas. |
| **Champignon mangé** | premier repas (voir [`champignon.md`](./champignon.md#leçon-de-michel)) | Michel commente sur le camp : il l'avait bien dit. Après un Non, il arrive une fois l'intoxication montée. |
| **Boule** | première visite du camp avec la Boule de cristal au sac (voir [`bonus.md`](./bonus.md#coffre-et-mimic)) — après la Plume, jamais en même temps | Courte. 1. Le parchemin du Volumen : l'ouvrir. Dans le Volumen, qui s'ouvre sur « Toutes » : 2. une question s'ouvre à droite, et la Boule de cristal, sous sa réponse, seule éclairée dans l'ombre du parchemin. Un clic sur elle, ou le Volumen refermé, finit la leçon. |
| **Filet** | première visite du camp avec le Filet à sangsues au sac (voir [`bonus.md`](./bonus.md#coffre-et-mimic)) — après la Boule, jamais en même temps | Courte, rien à faire que l'ouvrir et la refermer. 1. Le parchemin du Volumen : l'ouvrir. Dans le Volumen, qui s'ouvre sur « Sangsues » : 2. ce qu'elles sont, les questions qu'on rate encore et encore au rattrapage ; 3. le tri, les plus coriaces en tête, et comment s'en défaire : les apprendre autrement. 4. Le refermer. 5. Au revoir. |
| **Loot** | première question loot servie — la prochaine pour un joueur qui en a déjà croisé | Sur l'écran de question, pas au camp. Le chrono ne court pas et l'énoncé n'est pas servi tant que Michel parle (voir [`anti-triche.md`](./anti-triche.md#timer)). 1. L'annonce de la question loot, éclairée : réponds juste et tu ouvres un coffre. 2. Les objets magiques qu'il contient, avec une allusion au Mimic, sans le nommer. 3. Le retour d'une question loot toutes les 10 questions, chiffre lu dans les règles. 4. Le chrono repart : la dernière bulle passée, l'énoncé s'affiche et le joueur a son temps entier. |

La **question d'essai** (voir [`spec.md`](./spec.md#glossaire)) a l'écran d'une question d'ascension, mais ne compte pas : le serveur la juge comme une autre, sans rien écrire de la partie. Elle n'est pas dans le deck : les rubans montrent la partie telle qu'elle est, et son verdict ne leur ajoute rien. Rechargée avant « Suivant », elle ne revient pas : la leçon est déjà datée.

## Nouvelles

Une partie de ce qui touche le joueur se décide sans lui : une contestation tranchée par l'admin, un sort qu'un autre joueur lui lance, un cadeau de l'administration. Les **nouvelles** le lui disent à son retour, sur le **parchemin du poster du camp**, sous les sorts lancés sur lui, avec le titre « Pendant ton absence ». Toutes les phases du camp les montrent : l'attente, le rattrapage avant « Commencer », l'ascension au repos, le camp redescendu de la porte. Jamais ailleurs : rien ne s'annonce pendant une question, ni sur un verdict. Un joueur en pleine ascension les lit à son prochain passage au camp.

- **Contestation tranchée** : « Ta contestation sur « *énoncé* » a été **acceptée** » (ou **refusée**). Le joueur sait pourquoi ses vies ont bougé sans ouvrir le Volumen.
- **Cadeau** de l'administration : « Joyeux Noël ! Deux exemplaires de chaque sort t'attendent dans ton Grimoire. » Le cadeau de Noël 2026 (deux exemplaires de chacun des cinq sorts, et le succès « Joyeux Noël ») se donne au premier passage au camp, du 8 au 31 décembre 2026 inclus, heure de Paris, une fois par joueur, aux joueurs inscrits avant le 8 décembre : un nouveau venu fait son apprentissage des sorts, Vitalité d'abord (voir [`bonus.md`](./bonus.md)). Remis à zéro pendant l'offre, un joueur le reçoit de nouveau.
- **Sort reçu** d'un autre joueur, allié ou ennemi : « *Nom* t'a lancé *Sort* en magie blanche » (ou noire). Le sort s'écrit en toutes lettres et ouvre son infobulle, qui dit ce qu'il fait. Un sort lancé sur soi n'en est pas une : le joueur était là.

Chaque ligne porte un **« OK »** qui la retire, et sous le titre, dès qu'il y en a deux, un **« Tout marquer lu »** qui lit celles affichées : une nouvelle tombée entre l'affichage et le clic reste. Une nouvelle reste tant que le joueur ne l'a pas lue ainsi : recharger la page ne la perd pas. Le titre reste en place, seule la liste défile quand elle déborde.

Les **succès débloqués sans lui** (contestation tranchée, « Maudit », « Joyeux Noël ») ne sont pas des lignes : ils s'annoncent en **toast** à l'arrivée au camp, comme n'importe quel succès, puis ne reviennent plus. Voir [`succes.md`](./succes.md#affichage).

Rien ne part hors du jeu : ni message Discord, ni email.

## Inventaire

Nommé **Inventaire** côté joueur, ouvert par le sac du camp. Il montre les **Objets** du joueur — le Fromage, tant qu'il ne l'a pas donné à Michel, la Plume de copiste, la Boule de cristal et le Filet à sangsues que lui ont donnés des coffres, le Champignon appétissant cueilli au camp (voir [`champignon.md`](./champignon.md)), et les reliques des boss battus (voir [`boss.md`](./boss.md#récompense)) — puis la clé du boss de l'étage tant qu'elle n'est pas posée (voir [`boss.md`](./boss.md#obtention-de-la-clé)), et rien des sorts, qui vivent au Grimoire. Vide, il le dit dans l'univers du jeu.

Il s'ouvre **par-dessus le camp**, comme le Grimoire : un sac vu de face qui jaillit du bas et rebondit en se posant, son titre « Inventaire » au-dessus. Échap, la croix ou un clic à côté le referment. Tout se passe dans son volet ouvert, au-dessus du nœud, en deux parties :

- La **grille**, à gauche — 5 cases de large sur 20 de haut, qui défile verticalement. Un Objet par case ; les cases sans Objet restent dessinées, vides.
- La **page de détail**, à droite — une invite d'une ligne tant qu'aucun Objet n'est choisi. Un clic sur un Objet de la grille l'y montre : son image, sa description, et un bouton « Utiliser » s'il s'utilise.

## Sorts

Nommé **Grimoire** côté joueur. Atteignable **au camp seulement** (l'attente, le rattrapage tant qu'il n'a pas commencé, et l'ascension au repos), par le grimoire du camp. Il s'ouvre **par-dessus le camp**, qui reste affiché dessous : un livre ouvert qui jaillit du bas, grossit et rebondit en se posant, couvert d'étincelles, son titre « Grimoire » au-dessus. Échap, la croix ou un clic à côté le referment. Pas de version mobile pour l'instant. Trois choses :

- La **page des sorts**, page gauche — un rond par sort du catalogue. Un sort jamais obtenu y garde un point d'interrogation et ne se choisit pas ; un sort **découvert** — encore en poche ou déjà lancé — y montre son médaillon, même sans exemplaire, avec en pastille dorée ses exemplaires en poche — grise à zéro. Un clic le choisit, et la page droite le montre.
- Le **lancer**, page droite, en haut — tant que rien n'est choisi, une invite à choisir à la page des sorts. Le sort choisi y montre son nom, puis trois ronds dessinés qui portent ses médaillons — le sort en haut, sa magie blanche à gauche, sa magie noire à droite — et, sous chaque face, ce qu'elle fait (les définitions de son infobulle) ; ses exemplaires en poche sont écrits sous son nom ; puis un bouton par catégorie de cible (soi, allié, ennemi ; soi seulement sans équipe), éteints sans exemplaire ; « Sur moi » s'éteint aussi quand le joueur porte déjà ses deux effets positifs, et le Grimoire dit pourquoi ; « Sur un allié » et « Sur un ennemi » s'éteignent quand personne n'y est à portée, et le Grimoire le dit sans nommer personne (voir [`bonus.md`](./bonus.md#tirage-de-la-cible)). La cible réelle n'est pas annoncée avant : le tirage est pondéré mais imprévisible. Elle l'est après, au retour du lancer : le médaillon de la face lancée quitte son rond pour le centre de l'écran, s'y charge en tournant, éclate sous la foudre et s'envole, puis « Sort lancé sur … ! » jaillit au même endroit, en blanc dans un halo de la couleur de sa magie (or pour la blanche, violet pour la noire), un simple lien **OK** dessous. Le titre et la vignette restent jusqu'au OK ; le résultat s'écrit ensuite sous les boutons. Un lancer qui échoue fait retomber le médaillon, éteint. Purge sur soi passe d'abord par un choix : au clic sur « Sur moi », la page droite montre à la place du sort et de son historique le Pool Échecs du joueur, comme l'onglet « À revoir » du Volumen (énoncés, vingt par page), avec « Purger », allumé une fois une question choisie, et « Annuler ». Le lancer part ensuite comme les autres, et le résultat nomme la question retirée. Pool vide, la page le dit et rien ne part. Une question sortie du pool entre le choix et le lancer laisse le sort en poche, et la page demande d'en viser une autre (voir [ADR 0014](../docs/adr/0014-la-purge-blanche-se-vise.md)). Aucun budget de lancers : le joueur lance autant de sorts qu'il en a en poche.
- L'**historique**, dessous — les cinq derniers lancers du sort choisi, une ligne chacun : sa cible, et le jour (« Aujourd'hui », « Hier », « Il y a 3 jours », puis la date passé une semaine). Rien tant qu'aucun sort n'est choisi. C'est là que le lanceur apprend qui il a touché.

Hors du camp, le grimoire du camp n'est pas là pour l'ouvrir : les sorts en poche ne sont donc pas consultables. Si la partie quitte le camp pendant qu'il est ouvert, le Grimoire se ferme de lui-même. Le joueur voit passer son objet sur l'écran verdict, puis le retrouve à sa prochaine mort.

## Haut-faits

Le mur des Succès (voir [`succes.md`](./succes.md#affichage)). Atteignable **au camp seulement** (l'attente, puis le rattrapage tant qu'il n'a pas commencé), et **avec une équipe seulement**, par la bannière du camp. Il s'ouvre **par-dessus le camp**, qui reste affiché dessous : la bannière de la guilde du joueur (bleue pour les Méridiens, rouge pour les Fauteuillistes) tombe du haut de l'écran, s'étire au bout de sa course, remonte en se tassant et rebondit en se balançant, de moins en moins, avant de s'arrêter. Son titre « Haut-faits » s'y pose en haut, et dessous, plus petit, le compteur des succès obtenus sur le catalogue ; plus bas, une tuile par succès, dans une grille qui défile quand elle dépasse l'étoffe ; plus bas, au-dessus des emblèmes, le nom de la guilde et sa devise latine (voir [`lore.md`](./lore.md#guildes)). Échap, la croix ou un clic à côté la referment : elle remonte hors de l'écran.

Hors du camp, ou sans équipe, la bannière du camp n'est pas là pour l'ouvrir. Si la partie quitte le camp pendant qu'elle est ouverte, la bannière se ferme d'elle-même.

## Volumen

Le journal des questions vues. Atteignable **au camp seulement**, par le parchemin du camp. Tant que le joueur n'a vu aucune question depuis sa dernière remise à zéro, le parchemin n'est pas posé au camp : le Volumen n'aurait rien à relire. Il s'ouvre **par-dessus le camp**, qui reste affiché dessous : un parchemin qui se déroule de gauche à droite. Échap, la croix ou un clic à côté le referment. Deux usages à la fois : **réviser** avant le rattrapage, et **garder trace** de la culture récoltée.

Trois onglets, quatre avec le Filet à sangsues :

- **À revoir** — le **Pool Échecs**, avec les réponses : c'est une fiche de révision, pas une punition. Il n'y a ni classement ni score à défendre ; réviser pendant l'attente fait exactement ce que le jeu cherche à produire, et c'est ce qui rend le seuil de sortie du pool atteignable. Trié par **dernier échec**, du plus récent au plus ancien : une question ratée à nouveau en rattrapage remonte en tête, ce qui résiste est ce qu'on veut relire. C'est l'onglet ouvert à l'arrivée.
- **Sangsues** — **avec le Filet à sangsues** (voir [`spec.md`](./spec.md#glossaire)), les **Sangsues** du joueur, **tous étages confondus**, depuis la dernière remise à zéro, qu'elles soient encore au Pool Échecs ou non. Sans le Filet, l'onglet n'existe pas et le serveur refuse. Triées par **échecs de rattrapage**, du plus au moins ; à égalité, la vue la plus récente en tête.
- **Connues** — les questions vues justes, **tous étages confondus**, depuis la dernière remise à zéro. Une contestation acceptée y fait entrer la question.
- **Toutes** — toutes les questions vues, justes et fausses, tous étages confondus, depuis la dernière remise à zéro.

Dans **Connues** et **Toutes**, la vue la plus récente en tête.

La liste occupe la **gauche** du parchemin, sous les onglets, et défile : chaque ligne montre l'**énoncé** et le **verdict** (✓ ou ✗). Un clic sur une ligne l'ouvre à **droite**, dans les lignes du verdict de la Tour, en plus petit et sans animation : **Connue** ou **À revoir** (vert ou rouge) en tête de fiche, quelle que soit la longueur de la question, puis l'**énoncé** et la **réponse affichée** — pas la saisie du joueur. Avec la Plume, un clic sur l'énoncé ou sur la réponse la **copie** dans le presse-papiers ; une ligne sous la réponse le confirme, « Question copiée ! » ou « Réponse copiée ! », et s'efface seule ; la première fois, elle grave le succès « Ça, ça va dans mon Anki ! » (voir [`succes.md`](./succes.md#clins-dœil)). Avec la Boule de cristal, la boule se pose sous la réponse, centrée : elle grossit au survol, et un clic ouvre dans un nouvel onglet la page de la réponse : l'article quand le titre correspond, sinon la page d'homonymie ou de résultats de Wikipédia. Une question encore au Pool Échecs montre en pied de fiche ses **Réussites** sur le seuil de sortie (« 0/2 réussites pour sortir du Pool des Échecs »). Avec le Filet, une Sangsue y montre ses échecs de rattrapage (« Ratée 4 fois au rattrapage »), dans chaque onglet. Sur un écran étroit, la question ouverte passe au-dessus de la liste. Chaque onglet garde sa question ouverte.

**Pas de contestation depuis le Volumen** : la fiche ne propose pas le lien « Contester ». Une contestation en cours, ou refusée, se lit en revanche sous la réponse. La règle de ce qui est contestable ne change pas : voir [`validation.md`](./validation.md#quand).

**Une recherche et un filtre de catégorie**, **pour qui porte la Plume de copiste** (voir [`spec.md`](./spec.md#glossaire)) — sans elle, ni l'un ni l'autre ne s'affiche et le serveur refuse —, au-dessus de la liste, dans chaque onglet : le texte libre cherche dans l'**énoncé** et dans la **réponse affichée** (sans souci de la casse), la catégorie garde les questions qui la portent (voir [`spec.md`](./spec.md#glossaire)). Les deux se cumulent et s'appliquent à la liste comme au nombre de pages. Rien ne part à la frappe ni au choix : la **loupe** à côté des champs (ou Entrée) lance la recherche, et ramène à la première page. Chaque onglet garde les siens.

**Vingt questions par page**, et une pagination — précédent, numéros, suivant. Chaque onglet a la sienne.

**Hors du camp, le Volumen ne s'ouvre pas** — le parchemin du camp n'est pas là — et le serveur refuse de le lire. Ce n'est pas qu'une question de moment, comme pour les Sorts : le rattrapage tire ses questions dans le Pool Échecs, et lire leurs réponses pendant qu'il tourne serait tricher. Dès que le rattrapage est tiré, le Volumen se ferme ; il rouvre à l'attente suivante.

## Maintenance

Quand l'administration ferme le jeu, un joueur non-admin voit un écran qui le dit et
n'offre rien d'autre : ni question, ni attente, ni pool.

Il ne remplace pas une question en cours ni le verdict qui la suit — voir
[`admin.md`](./admin.md#maintenance). Il prend leur place au clic suivant.

## Mur mobile

Le jeu n'est pas encore pensé pour le mobile : plutôt qu'une version qu'on ne
garantit pas — vies perdues sur un clavier virtuel, focus perdu à la première
notification —, un écran le dit franchement. Sur le décor flou du camp, sans
cadre, un texte qui flotte : « La Haute Tour n'est malheureusement pas encore
disponible sur mobile ! », et l'invitation à revenir sur un ordinateur. Michel
surgit au coin bas-droit, comme en leçon. Rien d'autre à faire.

- **Ce qui décide, c'est le format de la fenêtre**, pas l'appareil : le site n'est
  pas responsive. Le mur s'affiche en portrait, ou sous 500 px de haut. Un
  téléphone est donc bloqué dans les deux sens, une tablette debout aussi ; une
  tablette couchée passe. Une fenêtre de bureau plus haute que large est bloquée
  comme un téléphone.
- **Il couvre tout le site, sauf les écrans d'administration** (`/admin`), qui
  restent consultables au format mobile. La connexion et les écrans de test
  `/test/*` restent derrière le mur, sans exception pour l'admin ni les joueurs
  test.
- **Il se décide en CSS**, avant tout script : le premier affichage est déjà le
  bon, le jeu ne passe jamais devant. Tourner l'appareil le fait apparaître ou
  disparaître sur-le-champ. La page reste chargée derrière, invisible et
  inatteignable : Entrée, qui fait passer à la suite sans viser d'élément, n'y
  fait rien. L'**écran de chargement** n'y télécharge rien non plus : un
  téléphone ne reçoit pas les images d'un jeu qu'il ne montre pas. Il part dès
  que le mur se lève.
- **Une question en cours n'est pas suspendue.** Basculer au format mobile en
  pleine question — tablette qu'on redresse, fenêtre qu'on étire — ne la met pas
  en pause : son chrono court derrière le mur, et elle part en l'état s'il
  s'achève. Revenir au bon format à temps la rend.

## Écrans d'administration

Réservés au flag admin, sous `/admin`. Voir [`admin.md`](./admin.md).

- **Dashboard** : les contestations en attente, visibles dès la connexion.
- **File de contestation** : pour chaque contestation, la réponse du joueur face aux réponses acceptées de la question ; accepter ou rejeter.
- **Questions** : liste filtrable par étage, création, édition, suppression, avec leurs réponses acceptées.
- **Whitelist** : liste des Discord IDs autorisés, et ajout.

## Ce qu'aucun écran joueur ne montre

- **Aucun classement**, nulle part. Le serveur classe bien les joueurs par progression pour pondérer le tirage des Sorts, mais ce classement ne sort jamais du serveur et n'est montré à personne.
- **Ni sorts ni Objets hors du camp** : le Grimoire et l'Inventaire n'existent qu'au camp.
- **Aucune réponse hors camp** : le Volumen, seul écran qui relit les réponses des questions vues, ne s'ouvre qu'au camp — le rattrapage tire dans ce qu'il montre.
- **Aucune cible avant le lancer** : le joueur choisit une catégorie, jamais une personne.
- **Aucun compteur de triche** : les pertes de focus sont enregistrées, mais aucun écran ne les compte.
- **Aucune question à venir** : rien n'annonce jamais l'énoncé suivant avant qu'il soit servi.

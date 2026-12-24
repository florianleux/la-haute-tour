# Boss — Étage 2 : le duel des éléments

Mini-jeu : **Éléments chimiques**. Le joueur et le boss citent chacun leur tour
un des 118 éléments du tableau périodique. Le premier qui cale perd la manche.

Suit le cadre général défini dans [`boss.md`](./boss.md), avec ses propres
nombres : **3 PV** et **3 combats** au plus. Une manche y tient lieu d'épreuve :
gagnée, elle retire 1 PV au boss ; perdue, une vie au joueur.

> **Implémenté, pas encore ouvert.** Le duel se joue sur son banc
> (`/test/boss/2`, admin) et, en jeu, par l'admin et les joueurs test. Les autres
> trouvent la porte scellée, voir [`boss.md`](./boss.md#porte-scellée). Il manque
> le nom du boss, sa figure, son introduction, sa relique, ses succès et
> l'illustration de la Porte de Véga : en attendant, il a la figure de Julien et
> la porte de la Lune.

## Une manche

- **Le joueur ouvre** chaque manche.
- Il a **15 s** par tour. Le boss répond ensuite, après 2 s de réflexion qui ne
  sont pas prises au joueur. Aucun clic à l'intérieur d'une manche ; « Suivant »
  ouvre la manche d'après.
- **Rien n'est retenu d'une manche à l'autre** : les éléments dits repartent de
  zéro.

### Le joueur cale

La manche est perdue tout de suite, sans second essai, quand :

- son chrono est écoulé ;
- ce qu'il a tapé n'est pas un élément, champ vide compris ;
- l'élément a déjà été dit dans la manche, par lui ou par le boss.

Une réponse ne vaut que pour le tour affiché quand elle part. Renvoyée après une
coupure alors que le serveur l'avait déjà jouée, elle ne compte pas une seconde
fois : le joueur retrouve la partie où elle en est.

Quitter la page trop longtemps envoie ce qui est tapé, comme partout. Voir
[`anti-triche.md`](./anti-triche.md#perte-de-focus).

### Le boss cale

Il cale quand assez d'éléments ont été dits **à deux** : 100 au 1er combat, 75
au 2e, 50 au 3e. Ce seuil varie de 5 en plus ou en moins, tiré à chaque manche.
Il n'est jamais montré ni envoyé au navigateur.

## Ce que le joueur voit

| Combat | Le boss cale vers | Éléments dits à l'écran |
|---|---|---|
| 1 | 100 | Seulement le dernier du boss |
| 2 | 75 | Les 10 derniers, en liste |
| 3 | 50 | Tous, à leur place dans le tableau périodique |

Au 3e combat, les cases vides du tableau restent muettes : le joueur voit où il
manque un élément, pas lequel. Le serveur n'envoie que ce que le combat montre.

## Le boss suit le joueur

Quand les **3 derniers éléments du joueur** ont quelque chose en commun, le boss
prend le sien au même endroit, et le dit une fois : « Oh, tu adores la première
ligne, à ce que je vois. » Sinon, il répond au hasard. Du plus précis au plus
vague, le premier qui convient l'emporte :

1. **L'ordre du tableau** : chaque élément est le suivant que personne n'a dit.
   Un élément pris par le boss au passage ne rompt pas la suite.
2. **La famille** : la même colonne, ou les lanthanides, ou les actinides.
3. **La ligne** du tableau.
4. **La première lettre**, sans l'accent : « Étain » est en E.

Un schéma épuisé ne se suit plus : le boss passe au suivant de la liste, ou au
hasard.

## Reconnaître un élément

La tolérance est celle de toutes les réponses, voir
[`validation.md`](./validation.md). Deux règles de plus :

- **Le nom, pas le symbole** : « Fe » n'est pas une réponse.
- Trois éléments ont un second nom admis : cæsium, wolfram et tennessine.

La liste est au catalogue `ELEMENTS` (`shared/utils/elements.ts`), pas en base.

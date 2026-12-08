# ADR 0014 — La Purge blanche se vise

**Date** : 2026-12-08
**Statut** : acceptée

## Contexte

La Purge blanche faisait sortir du Pool Échecs de la cible une question tirée au
hasard. Le joueur qui la lance sur lui-même connaît pourtant son pool : il le lit
au Volumen. Le hasard lui retirait parfois une question presque sortie, et lui
laissait celle qu'il n'arrive pas à retenir.

Sur un allié, le choix n'est pas possible tel quel. La cible est tirée par le
serveur et n'est connue qu'après le lancer (voir
[`bonus.md`](../../specs/bonus.md#tirage-de-la-cible)). Et aucun joueur ne voit le
pool d'un autre, dont les lignes portent les réponses.

## Décision

- **Sur soi**, le lanceur choisit la question (`aimedQuestion`). Le Grimoire
  lui montre son Pool Échecs au clic sur « Sur moi », et le lancer part avec la
  question visée. Le serveur l'exige (400 sans elle) et refuse une question
  absente du pool (409), dans les deux cas avant de consommer l'exemplaire. Pool
  vide, rien ne se choisit et rien ne part.
- **Sur un allié**, le serveur prend la pire question : celle aux plus d'échecs
  de rattrapage, donc une Sangsue d'abord, au hasard entre ex æquo. Le lanceur
  ne voit toujours ni l'allié avant le lancer, ni son pool.
- **La Purge noire** ne change pas : le compteur de réussites d'une question au
  hasard retombe à zéro.

## Conséquences

La Purge devient le remède des Sangsues : sur soi, le joueur peut viser la
sienne ; lancée par un allié, elle tombe d'abord sur elle.

Seule la Purge sur soi porte une question visée dans la requête du lancer, et
elle la porte toujours. Les autres lancers qui en portent une sont rejetés (400).

Le 409 se dit à l'écran : la question a quitté le pool entre le choix et le
lancer (une Purge d'allié, une contestation acceptée), et il faut en viser une
autre.

Sur soi, un pool vide ne gaspille plus l'exemplaire : la page ne propose pas de
lancer à vide. Sur un allié, le pool vide gaspille toujours, comme avant.

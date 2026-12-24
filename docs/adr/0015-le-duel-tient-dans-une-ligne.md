# ADR 0015 — Le duel tient dans une ligne par joueur

**Date** : 2026-12-22
**Statut** : acceptée

## Contexte

Le boss de l'étage 1 range ses épreuves dans `boss_trials` : dix lignes tirées à
l'ouverture du combat, jugées une à une. Le duel de l'étage 2 n'a pas ce rythme.
Une manche enchaîne une cinquantaine de tours de joueur, rien n'est tiré
d'avance, et un tour ne se relit jamais seul : pour en juger un, il faut tous les
éléments déjà dits.

## Décision

Le duel a sa table, `boss_duels`, avec **une ligne par joueur** réécrite à chaque
tour. Les éléments dits y sont une liste JSON, dans l'ordre. Chaque écriture est
gardée par le numéro du tour : deux réponses parties ensemble n'en jouent qu'une.
Le navigateur renvoie ce numéro avec la réponse : le tour suivant s'ouvre dans la
même écriture, et une réponse renvoyée après une coupure y serait jugée.

Le reste du combat ne change pas (PV, vies, attente, passage) : une manche finie
se juge par la même fonction qu'une épreuve.

## Alternatives écartées

- **Une ligne par élément dit.** Turso facture les lignes lues : relire la manche
  à chaque tour en coûterait jusqu'à cent, là où la ligne unique en coûte une.
- **Réutiliser `boss_trials`.** Une épreuve y porte un drapeau, obligatoire, et
  une réponse. Presque toutes ses colonnes seraient vides pour un duel.

## Conséquences

- Aucun historique des tours : une manche passée ne se rejoue pas et ne se compte
  pas en statistiques.
- La ligne vit comme les épreuves : gardée après une défaite, qui s'y lit pendant
  l'attente, écrasée au combat suivant, effacée au franchissement du palier.

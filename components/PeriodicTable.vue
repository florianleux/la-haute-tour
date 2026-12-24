<template>
  <!-- Dix-huit colonnes ; les lanthanides et les actinides sous le tableau,
       après une ligne vide. Une case non dite reste muette : son trou est
       l'indice. -->
  <div class="grid grid-cols-18 gap-[0.35cqw]">
    <div
      v-for="{ element, by, place } in cells"
      :key="element.number"
      class="flex aspect-square items-center justify-center rounded-[0.5cqw] border text-[2.7cqw] leading-none font-bold"
      :class="by ? SAID_INK[by] : 'border-white/15 bg-white/5'"
      :style="place"
      :title="by ? element.name : undefined"
    >
      {{ by ? element.symbol : '' }}
    </div>
  </div>
</template>

<script setup lang="ts">
// Le tableau périodique du 3e duel contre le boss de l'étage 2 : chaque élément
// dit s'inscrit dans sa case, à la couleur de qui l'a dit.
// Voir specs/boss-etage2-elements.md.
import type { SaidElement } from '~~/server/utils/duel'
import { ELEMENTS } from '~~/shared/utils/elements'
import type { ChemicalElement } from '~~/shared/utils/elements'
import { SAID_INK } from '~~/utils/duel'

const props = defineProps<{ said: SaidElement[] }>()

/** La ligne et la colonne d'une case : les deux séries, sans colonne, vont deux lignes sous le tableau. */
function placeOf({ number, period, group, family }: ChemicalElement): { gridRow: number, gridColumn: number } {
  return group === null
    ? { gridRow: period + 3, gridColumn: number - (family === 'lanthanides' ? 57 : 89) + 3 }
    : { gridRow: period, gridColumn: group }
}

const cells = computed(() => {
  const speakers = new Map(props.said.map(({ number, by }) => [number, by]))
  return ELEMENTS.map(element => ({ element, by: speakers.get(element.number), place: placeOf(element) }))
})
</script>

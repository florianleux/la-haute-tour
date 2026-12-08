<template>
  <!-- À la place du détail du sort, sur la page droite du Grimoire : les
       questions du Pool Échecs du joueur, la plus récemment ratée d'abord, comme
       l'onglet « À revoir » du Volumen. Une seule se vise. -->
  <div class="flex min-h-0 flex-1 flex-col">
    <p class="font-bold">
      Quelle question purger ?
    </p>

    <BaseParchmentNote v-if="failed" fixed tone="danger" class="mt-2">
      Impossible de lire ton Pool Échecs. Recharge la page.
    </BaseParchmentNote>

    <!-- Pool vide : rien à viser, et le sort reste en poche. -->
    <QuestionLogPageList
      v-else
      class="mt-2"
      :entries="entries"
      :page="page"
      :page-count="pageCount"
      :loading="loading"
      :loaded="loaded"
      :selected-id="aimed?.questionId ?? null"
      :empty-message="loaded && !entries.length ? 'Ton Pool Échecs est vide : rien à purger.' : null"
      @select="aimed = $event"
      @page="load"
    />

    <div class="mt-3 flex flex-wrap gap-2">
      <BaseButton variant="parchment" :disabled="!aimed" @click="aimed && $emit('aim', aimed)">
        Purger
      </BaseButton>
      <BaseButton variant="parchment" @click="$emit('cancel')">
        Annuler
      </BaseButton>
    </div>
  </div>
</template>

<script setup lang="ts">
// Le choix de la question visée (`aimedQuestion`) par une Purge sur soi : le
// joueur voit son propre pool, il vise. Sur un allié, rien ne se vise — le
// serveur prend sa pire question. Voir docs/adr/0014-la-purge-blanche-se-vise.md.
import type { QuestionLogEntryView } from '~~/server/utils/game'

defineEmits<{
  aim: [aimed: QuestionLogEntryView]
  cancel: []
}>()

const { entries, page, pageCount, loading, loaded, failed, load } = useQuestionLog('missed')

/** La question visée, gardée d'une page à l'autre. */
const aimed = ref<QuestionLogEntryView | null>(null)

onMounted(() => load(1))
</script>

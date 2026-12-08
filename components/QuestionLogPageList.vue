<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <!-- La première page en route : la silhouette des lignes à venir. Une page
         tournée, elle, garde la précédente à l'écran, pâlie le temps de la
         lecture. -->
    <ul v-if="!loaded" class="flex flex-col gap-2 pr-2" aria-busy="true">
      <li v-for="width in SKELETON_WIDTHS" :key="width" class="rounded-lg border border-amber-900/25 px-4 py-3">
        <BaseSkeleton parchment :width="width" />
      </li>
    </ul>

    <template v-else>
      <ul
        class="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-2 transition-opacity"
        :class="loading ? 'opacity-50' : ''"
        :aria-busy="loading"
      >
        <QuestionLogEntry
          v-for="entry in entries"
          :key="entry.questionId"
          :entry="entry"
          :selected="entry.questionId === selectedId"
          @select="$emit('select', entry)"
        />
        <li v-if="emptyMessage" class="text-sm italic text-amber-900/60">
          {{ emptyMessage }}
        </li>
      </ul>

      <BasePagination
        :model-value="page"
        :page-count="pageCount"
        :disabled="loading"
        parchment
        class="mt-4"
        @update:model-value="$emit('page', $event)"
      />
    </template>
  </div>
</template>

<script setup lang="ts">
// Une page de questions vues, sur parchemin : la silhouette pendant la première
// lecture, puis les lignes et la pagination. Ce qui la remplit — un onglet du
// Volumen, le Pool Échecs que vise une Purge sur soi — vient de useQuestionLog,
// chez l'appelant ; le choix d'une ligne lui revient aussi.
import type { QuestionLogEntryView } from '~~/server/utils/game'

defineProps<{
  entries: QuestionLogEntryView[]
  page: number
  pageCount: number
  /** Une page est en route. */
  loading: boolean
  /** Faux tant qu'aucune page n'est revenue. */
  loaded: boolean
  /** La ligne choisie, marquée comme telle. */
  selectedId: string | null
  /** Ce que dit une page vide ; rien tant qu'elle n'est pas revenue. */
  emptyMessage?: string | null
}>()

defineEmits<{
  select: [entry: QuestionLogEntryView]
  page: [page: number]
}>()

// Des longueurs différentes, comme de vrais énoncés.
const SKELETON_WIDTHS = ['w-3/4', 'w-1/2', 'w-2/3', 'w-5/6', 'w-3/5']
</script>

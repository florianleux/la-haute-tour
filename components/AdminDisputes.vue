<template>
  <BaseSection title="À traiter">
    <template #lead>
      Accepter, c'est établir que le joueur avait raison : sa réponse rejoint les
      réponses acceptées pour tout le monde, son verdict est corrigé et une vie lui revient.
    </template>

    <BaseNotice v-if="settleFailed">
      L'arbitrage a échoué. Réessaie.
    </BaseNotice>
    <BaseNotice v-if="failed">
      Impossible de lire les contestations. Recharge la page.
    </BaseNotice>

    <BaseList :empty="empty" class="mt-6">
      <li
        v-for="index in (firstLoad ? SKELETONS : 0)"
        :key="`skeleton-${index}`"
        class="space-y-2 px-4 py-3"
      >
        <BaseSkeleton height="h-4" width="w-2/3" />
        <BaseSkeleton height="h-3" width="w-1/2" />
        <BaseSkeleton height="h-3" width="w-3/5" />
      </li>

      <DisputeRow
        v-for="dispute in disputes"
        :key="dispute.id"
        :statement="dispute.statement"
        :username="dispute.username"
        :submitted-answer="dispute.submittedAnswer"
      >
        <BaseHint class="mt-1">
          Acceptées : {{ dispute.acceptedAnswers.join(' · ') || 'aucune' }} — affichée :
          <AnswerLabel :label="dispute.answerLabel" />
        </BaseHint>

        <template #aside>
          <div class="flex gap-2">
            <BaseButton
              :loading="isDeciding(dispute.id, 'accepted')"
              :disabled="Boolean(deciding)"
              @click="decide(dispute.id, 'accepted')"
            >
              Accepter
            </BaseButton>
            <BaseButton
              variant="ghost"
              :loading="isDeciding(dispute.id, 'rejected')"
              :disabled="Boolean(deciding)"
              @click="decide(dispute.id, 'rejected')"
            >
              Rejeter
            </BaseButton>
          </div>
        </template>
      </DisputeRow>
    </BaseList>
  </BaseSection>

  <BaseSection title="Historique" class="mt-10">
    <template #lead>
      Les derniers verdicts rendus, le plus récent en tête.
    </template>

    <BaseNotice v-if="failed">
      Impossible de lire l'historique. Recharge la page.
    </BaseNotice>

    <BaseList :empty="historyEmpty" class="mt-6">
      <DisputeRow
        v-for="dispute in history"
        :key="dispute.id"
        :statement="dispute.statement"
        :username="dispute.username"
        :submitted-answer="dispute.submittedAnswer"
      >
        <template #when>
          — {{ formatDayTime(dispute.settledAt) }}
        </template>

        <template #aside>
          <span class="font-semibold first-letter:uppercase" :class="VERDICT_TONES[dispute.verdict]">
            {{ VERDICT_LABELS[dispute.verdict] }}
          </span>
        </template>
      </DisputeRow>
    </BaseList>
  </BaseSection>
</template>

<script setup lang="ts">
import type { DisputeVerdict } from '~~/server/utils/disputes'

// La file d'arbitrage, en tête du dashboard : l'admin la voit dès sa connexion.
// Voir specs/admin.md#notification-des-contestations.
const { disputes, history, failed, loading, settle } = await useAdminDisputes()

const settleFailed = ref(false)
// Le bouton exact sur lequel on vient de cliquer : lui seul montre son loader,
// sinon toute la file se met à tourner pour un seul arbitrage.
const deciding = ref<string | null>(null)

function isDeciding(id: number, verdict: DisputeVerdict): boolean {
  return deciding.value === `${id}:${verdict}`
}

async function decide(id: number, verdict: DisputeVerdict): Promise<void> {
  deciding.value = `${id}:${verdict}`
  settleFailed.value = !(await settle(id, verdict))
  deciding.value = null
}

// La première lecture n'a encore rien à montrer : on montre la forme de la file.
// Une relecture garde la file en place — le bouton cliqué porte son loader.
const firstLoad = computed(() => loading.value && disputes.value.length === 0)
const SKELETONS = 3

const empty = computed(
  () => (disputes.value.length || failed.value || firstLoad.value
    ? null
    : 'Aucune contestation en attente.'),
)

// L'historique se lit avec la file, dans la même requête : vide, il ne le dit
// qu'une fois la lecture finie.
const historyEmpty = computed(
  () => (history.value.length || failed.value || loading.value ? null : 'Aucun verdict rendu.'),
)

/** La couleur de chaque verdict, sur le fond sombre de l'admin. */
const VERDICT_TONES: Record<DisputeVerdict, string> = {
  accepted: 'text-emerald-400',
  rejected: 'text-rose-400',
}
</script>

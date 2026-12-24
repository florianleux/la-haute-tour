<template>
  <div class="contents">
    <BossTrialFrame
      :seconds-left="turnSeconds"
      :correct="duel.end ? won : null"
      :action-label="actionLabel"
      :busy="busy"
      :motion="motion"
      @send="send('click')"
      @advance="emit('advance')"
    >
      <template v-if="duel.end">
        <VerdictHeadline
          :cheer="headline.cheer"
          large
          :class="headline.ink"
        >
          {{ headline.text }}
        </VerdictHeadline>
        <PlayText
          role="detail"
          large
          :class="MOON_INK.teal"
        >
          {{ roundEndLine(duel.end) }}
        </PlayText>
      </template>

      <template v-else>
        <IntoxicationPip v-if="intoxicated" class="w-[5dvh]" />
        <PlayText role="progress" :class="MOON_INK.tealSoft">
          Manche {{ duel.round + 1 }}
        </PlayText>

        <!-- Le boss parle ici. Une hauteur fixe : le champ ne bouge pas d'un
             tour à l'autre, le joueur y tape déjà. -->
        <div
          class="flex h-[14dvh] flex-col items-center justify-center gap-[0.8dvh]"
          aria-live="polite"
        >
          <PlayText
            v-if="duel.bossElement === null"
            role="detail"
            large
            :class="MOON_INK.navy"
          >
            À toi d'ouvrir : cite un élément chimique.
          </PlayText>
          <PlayText
            v-else-if="thinking"
            role="detail"
            large
            class="motion-safe:animate-pulse"
            :class="MOON_INK.tealSoft"
          >
            Le boss réfléchit…
          </PlayText>
          <template v-else>
            <PlayText role="aside" large :class="MOON_INK.tealSoft">
              Le boss répond
            </PlayText>
            <PlayText role="answer" large :class="MOON_INK.navy">
              {{ elementOf(duel.bossElement).name }}
            </PlayText>
          </template>
        </div>

        <BaseParchmentInput
          :model-value="modelValue"
          tone="moon"
          :shifted="intoxicated"
          @update:model-value="emit('update:modelValue', $event)"
          @submit="send('enter')"
        />

        <EmptyAnswerNotice :method="heldEmptySend" />
      </template>
    </BossTrialFrame>

    <!-- Le boss commente le schéma qu'il vient de repérer, au-dessus de sa
         tête. La scène est le conteneur : la fenêtre se règle en `cqw`. -->
    <div class="pointer-events-none fixed inset-0 z-20 @container">
      <Transition
        enter-active-class="motion-safe:transition-opacity motion-safe:duration-300"
        enter-from-class="opacity-0"
        leave-active-class="motion-safe:transition-opacity motion-safe:duration-300"
        leave-to-class="opacity-0"
      >
        <BaseDialogueWindow
          v-if="duel.remark && !thinking"
          :remark="withNonBreakingSpaces(duel.remark)"
          :colors="colors"
          class="absolute left-[3%] top-[6dvh] w-[28cqw]"
        />
      </Transition>
    </div>

    <!-- Ce que ce combat laisse voir des éléments dits, entre le cadre et le
         bord droit, au-dessus du joueur. -->
    <div
      v-if="duel.memory !== 'none'"
      class="fixed left-[calc(50vw+27dvh)] right-[2vw] top-[14dvh] z-10 @container"
    >
      <div class="rounded-[2cqw] bg-slate-950/70 p-[3cqw]">
        <PlayText role="progress" class="mb-[2cqw] text-center text-cyan-100">
          {{ duel.memory === 'recent' ? 'Les derniers dits' : 'Déjà dits' }}
        </PlayText>
        <PeriodicTable v-if="duel.memory === 'all'" :said="shown" />
        <ul v-else class="grid grid-cols-2 gap-[1.6cqw]">
          <li
            v-for="{ number, by } in shown"
            :key="number"
            class="rounded-[1cqw] border px-[2cqw] py-[1cqw] text-center text-[4cqw] font-semibold"
            :class="SAID_INK[by]"
          >
            {{ elementOf(number).name }}
          </li>
        </ul>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
// Le duel du boss de l'étage 2 : joueur et boss citent chacun leur tour un
// élément chimique, et le premier qui cale perd la manche. Posé au milieu de
// l'arène (BossArena), en jeu comme sur le banc (pages/test/boss/2/index.vue). Il ne
// juge rien : tout vient du duel servi. Voir specs/boss-etage2-elements.md.
import type { DuelView } from '~~/server/utils/duel'
import type { BossOutcome } from '~~/server/utils/mechanics'
import { elementOf } from '~~/shared/utils/elements'
import { bossThinks, roundEndLine, SAID_INK } from '~~/utils/duel'
import { MOON_INK, withNonBreakingSpaces } from '~~/utils/typography'
import type { CardMotion } from '~/composables/useCardMotion'
import type { SendMethod } from '~/composables/useEmptyAnswerHold'

const props = defineProps<{
  duel: DuelView
  outcome: BossOutcome | null
  secondsLeft: number | null
  modelValue: string
  intoxicated?: boolean
  /** Les couleurs de la fenêtre du boss, au catalogue des introductions. */
  colors?: string
  /** Le bouton sous la fin d'une manche ; absent, aucun. */
  actionLabel: string | null
  busy?: boolean
  motion?: CardMotion
}>()

const emit = defineEmits<{ 'update:modelValue': [value: string], 'submit': [], 'advance': [] }>()

const thinking = computed(() => bossThinks(props.duel, props.secondsLeft))
/** Le temps du joueur : la réflexion du boss, comptée par le serveur, ne s'affiche pas. */
const turnSeconds = computed(() => (props.secondsLeft === null ? null : Math.min(props.secondsLeft, props.duel.timerMs / 1000)))
/** Tant que le boss réfléchit, son élément ne paraît pas non plus dans la liste ou le tableau. */
const shown = computed(() => (thinking.value ? props.duel.said.slice(0, -1) : props.duel.said))
const won = computed(() => props.duel.end?.reason === 'bossStalled')

// Une réponse vide attend d'être confirmée, comme aux drapeaux.
const { heldEmptySend, holds } = useEmptyAnswerHold(() => props.modelValue, () => props.duel.expiresAt ?? undefined)

/** Pas pendant que le boss réfléchit : le joueur répondrait sans avoir lu, et pourrait redire son élément. */
function send(method: SendMethod): void {
  if (!thinking.value && (props.busy || !holds(method))) {
    emit('submit')
  }
}

const headline = computed(() => {
  if (props.outcome === 'victory') {
    return { text: 'Victoire !', ink: 'text-emerald-700', cheer: true }
  }
  if (props.outcome === 'passed') {
    return { text: 'Le boss te laisse passer', ink: 'text-amber-700', cheer: false }
  }
  return won.value
    ? { text: 'Manche gagnée !', ink: 'text-emerald-700', cheer: true }
    : { text: 'Manche perdue...', ink: 'text-rose-700', cheer: false }
})
</script>

<template>
  <BossTrialFrame
    :seconds-left="secondsLeft"
    :correct="verdict?.correct ?? null"
    :action-label="actionLabel"
    :busy="busy"
    :motion="motion"
    @send="send('click')"
    @advance="emit('advance')"
  >
    <template v-if="verdict === null">
      <IntoxicationPip v-if="intoxicated" class="w-[5dvh]" />
      <!-- Les drapeaux en `drop-shadow`, pas en `box-shadow` : dix sont
           détourés (transparence), et l'ombre doit suivre leur contour, pas
           leur boîte. Le cadre grossit (chute, saut) : à vérifier sur iPad
           (CLAUDE.md, Styling). -->
      <img
        :src="`/images/boss/1/flags/${image}.webp`"
        alt="Le drapeau à reconnaître"
        class="aspect-2/1 w-[39dvh] object-contain drop-shadow-md"
      >
      <BaseParchmentInput
        :key="image"
        :model-value="modelValue"
        tone="moon"
        :shifted="intoxicated"
        @update:model-value="emit('update:modelValue', $event)"
        @submit="send('enter')"
      />

      <EmptyAnswerNotice :method="heldEmptySend" />
    </template>

    <template v-else>
      <!-- Les lignes du verdict, 20 % plus grandes que celles d'une
           question : la carte du boss est plus étroite. -->
      <VerdictHeadline
        :cheer="headline.cheer"
        large
        :class="headline.ink"
      >
        {{ headline.text }}
      </VerdictHeadline>
      <!-- Le drapeau rappelé, comme l'énoncé au verdict d'une question
           (VerdictLines) : plus petit, pour laisser la place à la réponse. -->
      <img
        :src="`/images/boss/1/flags/${image}.webp`"
        alt="Le drapeau de l'épreuve"
        class="aspect-2/1 w-[24dvh] object-contain drop-shadow-md"
      >
      <PlayText
        role="answer"
        large
        :class="MOON_INK.teal"
      >
        {{ answer?.name }}
      </PlayText>
      <!-- Ce qui situe le drapeau, plus petit, à la ligne (splitFlagLabel) :
           collé au nom, sous l'écart des autres lignes de la carte. -->
      <PlayText
        v-if="answer?.detail"
        role="detail"
        large
        class="-mt-[1.4dvh]"
        :class="MOON_INK.tealSoft"
      >
        {{ answer?.detail }}
      </PlayText>
      <!-- Comme au verdict d'une question (VerdictLines). -->
      <PlayText
        role="aside"
        large
        :class="MOON_INK.tealSoft"
      >
        Ta réponse : {{ verdict.submittedAnswer || '(rien)' }}
      </PlayText>
    </template>
  </BossTrialFrame>
</template>

<script setup lang="ts">
// L'épreuve du boss de l'étage 1 : un drapeau, sa saisie, son verdict, dans le
// cadre commun (BossTrialFrame). Posée au milieu de l'arène (BossArena), en jeu (BossFightCard) comme sur le banc
// (pages/test/boss/1.vue). Elle ne juge rien : le verdict vient de l'appelant.
// Voir specs/boss-etage1-drapeaux.md.
import type { BossVerdict } from '~~/server/utils/boss'
import { splitFlagLabel } from '~~/utils/flagLabel'
import { MOON_INK } from '~~/utils/typography'
import type { SendMethod } from '~/composables/useEmptyAnswerHold'
import type { CardMotion } from '~/composables/useCardMotion'
import type { BossOutcome } from '~~/server/utils/mechanics'

const props = defineProps<{
  /** Le nom opaque du drapeau, sous public/images/boss/1/flags/. */
  image: string
  secondsLeft: number | null
  /** Null tant que le drapeau attend sa réponse. */
  verdict: Pick<BossVerdict, 'correct' | 'answerLabel' | 'submittedAnswer'> | null
  /**
   * Le terme du combat, que le verdict annonce à la place de juste ou faux. La
   * défaite, elle, garde le verdict ordinaire : son outro (BossOutro) suit.
   */
  outcome: BossOutcome | null
  modelValue: string
  /** Le joueur est intoxiqué : l'icône de l'effet, et le clavier décalé. */
  intoxicated?: boolean
  /** Le bouton sous le verdict ; absent, aucun. Sous le drapeau, c'est « Valider ». */
  actionLabel: string | null
  busy?: boolean
  /** L'attente d'un geste, comme sur PlayFrame : `judging` sur Valider, `leaving` sur Suivant. */
  motion?: CardMotion
}>()

const emit = defineEmits<{ 'update:modelValue': [value: string], 'submit': [], 'advance': [] }>()

// Une réponse vide attend d'être confirmée, comme à l'ascension (QuestionCard).
const { heldEmptySend, holds } = useEmptyAnswerHold(() => props.modelValue, () => props.image)

function send(method: SendMethod): void {
  if (props.busy || !holds(method)) {
    emit('submit')
  }
}

const answer = computed(() => (props.verdict ? splitFlagLabel(props.verdict.answerLabel) : null))

const headline = computed(() => {
  if (props.outcome === 'victory') {
    return { text: 'Victoire !', ink: 'text-emerald-700', cheer: true }
  }
  if (props.outcome === 'passed') {
    return { text: 'Le boss te laisse passer', ink: 'text-amber-700', cheer: false }
  }
  return props.verdict?.correct
    ? { text: 'Correct !', ink: 'text-emerald-700', cheer: true }
    : { text: 'Incorrect...', ink: 'text-rose-700', cheer: false }
})
</script>

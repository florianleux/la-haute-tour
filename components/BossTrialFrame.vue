<template>
  <!-- Le cadre de l'épreuve, son médaillon et son bouton, dessinés pour le
       boss (public/images/boss/1/trial-*.webp). Au milieu, le slot : ce que
       l'épreuve montre, le champ, puis le verdict. Tout est en `dvh`, réglé
       sur une fenêtre de 880 px de haut (1dvh = 8,8 px) : le cadre garde sa
       place et sa part de l'écran à toute taille. L'enveloppe, invisible, fait
       101,8dvh (896 px) : le bouton, dimensionné en `cqw`, s'y ancre.
       Les gestes sont ceux de l'ascension (PlayFrame) : à l'arrivée, le cadre
       tombe, le médaillon et le bouton suivent (`data-arriving`) ; il saute de
       joie sur le juste, encaisse un coup sur le faux (`reaction`). -->
  <div
    class="group fixed left-1/2 top-[14dvh] z-10 w-[101.8dvh] -translate-x-1/2 @container text-center"
    :class="reaction"
    :data-arriving="arriving || undefined"
  >
    <!-- Le cadre visible (638×795) : 49,2dvh de large, la hauteur de l'ancien
         cadre provisoire (61,3dvh). Ses textes, en `cqw`, se règlent sur lui,
         bordure dorée déduite (2,5 % de chaque côté). Le drapeau y fait 39dvh. -->
    <div
      class="relative mx-auto aspect-638/795 w-[49.2dvh] origin-bottom bg-[url(/images/boss/1/trial-frame.webp)] bg-contain bg-center bg-no-repeat @container group-data-arriving:motion-safe:animate-drop-in"
      :class="lift"
    >
      <!-- Le médaillon aux deux lunes, à cheval sur le bord haut, dans les
           proportions de son dessin (378 px pour un cadre de 638) : chrono, puis
           juste/faux, au centre du grand disque (45 % de sa hauteur). -->
      <PlayMedallion
        ratio="378 / 216"
        ink="top-[45%] text-[17cqw]"
        class="top-0 w-[29.1dvh] bg-[url(/images/boss/1/trial-timer.webp)] group-data-arriving:motion-safe:animate-medallion-drop [--enter-delay:0.3s]"
        :class="motion && CARD_MOTIONS[motion].medallion"
      >
        <PlayText
          v-if="correct === null"
          role="timer"
          as="span"
          :class="MOON_INK.navy"
        >
          {{ secondsLeft }}
        </PlayText>
        <VerdictMark
          v-else
          :correct="correct"
        />
      </PlayMedallion>

      <!-- Le panneau : l'encre remonte au jugement, le verdict glisse et
           s'efface sur « Suivant » (`motion`). -->
      <div
        class="flex h-full flex-col items-center justify-center gap-[1.8dvh] px-[2.5dvh]"
        :class="motion && CARD_MOTIONS[motion].panel"
      >
        <slot />
      </div>
    </div>

    <BaseCardButton
      v-if="correct === null || actionLabel"
      :label="correct === null ? 'Valider' : actionLabel!"
      :loading="busy"
      anchor="image-bottom"
      face="moon"
      @click="correct === null ? emit('send') : emit('advance')"
    />
  </div>
</template>

<script setup lang="ts">
// Le cadre d'une épreuve de boss, le même pour tous les mini-jeux : son
// médaillon, son bouton et ses gestes. Les drapeaux (BossFlagTrial) et le duel
// (BossDuel) remplissent son milieu.
import { MOON_INK } from '~~/utils/typography'
import { CARD_MOTIONS, CARD_REACTIONS } from '~/composables/useCardMotion'
import type { CardMotion } from '~/composables/useCardMotion'

const props = defineProps<{
  secondsLeft: number | null
  /** Null tant que l'épreuve attend sa réponse, puis juste ou faux. */
  correct: boolean | null
  /** Le bouton sous le verdict ; absent, aucun. Pendant l'épreuve, c'est « Valider ». */
  actionLabel: string | null
  busy?: boolean
  /** L'attente d'un geste, comme sur PlayFrame : `judging` sur Valider, `leaving` sur Suivant. */
  motion?: CardMotion
}>()

const emit = defineEmits<{ send: [], advance: [] }>()

/** Le cadre saute de joie sur le juste, encaisse un coup sur le faux. */
const reaction = computed(() => (props.correct === null ? '' : CARD_REACTIONS[props.correct ? 'hop' : 'hit']))

// Les gestes de l'ascension (useCardMotion) : il tombe à l'arrivée, monte au
// jugement et retombe au verdict.
const { arriving, lift } = useCardMotion(() => props.motion, { arriving: true, settling: false })
</script>

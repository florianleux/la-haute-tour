<template>
  <div class="contents">
    <BossFightCard
      :key="games"
      :lives="fighter.lives"
      :max-lives="rules.lives"
      :boss="boss"
      :stage="STAGE"
      :player-name="user?.displayName ?? ''"
      :portrait="playerPortrait(user?.gender ?? null)"
      :model-value="typed"
      :seconds-left="secondsLeft"
      :submitting="false"
      :action="{ label: 'Suivant', move: 'advance' }"
      :advancing="false"
      :defeated="defeated"
      @update:model-value="typed = $event"
      @submit="answer"
      @advance="next"
    />

    <!-- Le combat, qui fait la difficulté : changer d'onglet en ouvre un neuf. -->
    <BaseTabs
      v-model="fight"
      :tabs="FIGHTS"
      class="fixed left-1/2 top-2 z-30 -translate-x-1/2 rounded-lg bg-slate-950/70"
    />
  </div>
</template>

<script setup lang="ts">
// Banc du duel contre le boss de l'étage 2 : la carte du jeu (BossFightCard),
// et le moteur du serveur joué dans la page, sans partie réelle. Un onglet par
// combat. `?stall=6` fait caler le boss au 6e élément cité à deux, pour voir la
// fin d'une manche sans en citer cent. Admin seulement.
// Voir specs/boss-etage2-elements.md.
import type { BossView } from '~~/server/utils/boss'
import type { User } from '~~/server/db/schema'
import { duelView, openRound, playTurn, roundWinner } from '~~/server/utils/duel'
import type { Duel } from '~~/server/utils/duel'
import { bossFightOpening, bossFightState, bossOutcome, judgeTrial } from '~~/server/utils/mechanics'
import { rulesForFloor } from '~~/server/utils/rules'
import { bossStageOf } from '~~/utils/bossStage'

definePageMeta({ admin: true })

const stall = Number(useRoute().query.stall) || null
const rules = {
  ...rulesForFloor(2),
  ...stall ? { duelStalls: [stall], duelStallSpread: 0 } : {},
}
const STAGE = bossStageOf(2)
const FIGHTS = [
  { id: '1', label: 'Combat 1' },
  { id: '2', label: 'Combat 2' },
  { id: '3', label: 'Combat 3' },
]

const { user } = await useCurrentUser()

const fight = ref('1')
/** Chaque combat neuf remonte la carte. */
const games = ref(0)
const typed = ref('')
const defeated = ref(false)
const now = useClockTick(250)

type Fighter = Pick<User, 'bossHp' | 'lives' | 'bossAttemptNumber'>
const opening = (): Fighter => bossFightOpening({ lives: rules.lives, bossAttemptNumber: Number(fight.value) - 1 }, rules)
const fighter = ref<Fighter>(opening())
const duel = ref<Duel>(openRound(null, Number(fight.value), rules, new Date(), Math.random))

const boss = computed((): BossView => ({
  hp: rules.bossHp - duel.value.roundsWon,
  maxHp: rules.bossHp,
  trial: null,
  verdict: null,
  duel: duelView(duel.value, fighter.value.bossAttemptNumber, rules),
  outcome: bossOutcome(bossFightState(fighter.value, true)),
  relic: null,
}))

const secondsLeft = computed(() => (duel.value.expiresAt
  ? Math.max(0, Math.ceil((duel.value.expiresAt.getTime() - now.value) / 1000))
  : null))

function restart(): void {
  fighter.value = opening()
  duel.value = openRound(null, Number(fight.value), rules, new Date(), Math.random)
  typed.value = ''
  defeated.value = false
  games.value++
}
// Le premier combat part du navigateur : son chrono, pris au rendu serveur, aurait déjà couru.
onMounted(restart)
watch(fight, restart)

function answer(): void {
  if (duel.value.roundEnd !== null) {
    return
  }
  duel.value = playTurn(duel.value, typed.value, rules, new Date(), Math.random)
  typed.value = ''
  const winner = roundWinner(duel.value)
  if (winner) {
    fighter.value = { ...fighter.value, ...judgeTrial(fighter.value, winner === 'player', rules, new Date()) }
  }
}

/** « Suivant » : la manche d'après, l'outro de la défaite, puis un combat neuf. */
function next(): void {
  if (boss.value.outcome === 'defeat' && !defeated.value) {
    defeated.value = true
  }
  else if (boss.value.outcome) {
    restart()
  }
  else {
    duel.value = openRound(duel.value, Number(fight.value), rules, new Date(), Math.random)
  }
}

// À zéro, ce qui est saisi part, comme au jeu.
watch(secondsLeft, left => left === 0 && answer())
</script>

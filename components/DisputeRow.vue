<template>
  <!-- Une contestation dans une liste admin : l'énoncé, qui a répondu quoi,
       le détail propre à la liste dessous et, à droite, ses gestes ou son
       verdict. Partagée par la file et l'historique. -->
  <li class="flex items-start justify-between gap-4 px-4 py-3 text-sm">
    <div>
      <p class="font-medium text-slate-100">
        {{ statement }}
      </p>
      <BaseHint class="mt-1">
        {{ username }} a répondu « {{ submittedAnswer }} »<slot name="when" />
      </BaseHint>
      <slot />
    </div>

    <div class="shrink-0">
      <slot name="aside" />
    </div>
  </li>
</template>

<script setup lang="ts">
defineProps<{
  statement: string
  username: string
  submittedAnswer: string
}>()

defineSlots<{
  /** Accolé à la réponse : la date d'un verdict. */
  when?: () => unknown
  /** Sous la réponse : ce que la liste ajoute. */
  default?: () => unknown
  /** À droite : les gestes ou le verdict. */
  aside?: () => unknown
}>()
</script>

import type { Ref } from 'vue'
import type { DisputeHistoryPage, SettledDispute } from '~~/server/utils/disputes'

export interface AdminDisputeHistory {
  disputes: Ref<SettledDispute[]>
  /** La page affichée, à partir de 1. */
  page: Ref<number>
  pageCount: Ref<number>
  /** True when the history could not be read: an empty list would be a lie. */
  failed: Ref<boolean>
  loading: Ref<boolean>
  refresh: () => Promise<void>
}

/**
 * L'historique des verdicts rendus, sous la file de contestation, page par page.
 * Admin seulement — la garde serveur est ce qui protège.
 * Voir specs/admin.md#file-de-contestation.
 */
export async function useAdminDisputeHistory(): Promise<AdminDisputeHistory> {
  const page = ref(1)

  const { data, error, status, refresh } = await useAsyncData<DisputeHistoryPage>(
    'admin-dispute-history',
    () => $fetch<DisputeHistoryPage>('/api/admin/disputes/history', {
      ...useApiFetchOptions(),
      query: { page: page.value },
    }),
    { default: (): DisputeHistoryPage => ({ disputes: [], pageCount: 1 }) },
  )

  watch(page, () => refresh())

  return {
    disputes: computed<SettledDispute[]>(() => data.value?.disputes ?? []),
    page,
    pageCount: computed<number>(() => data.value?.pageCount ?? 1),
    failed: computed<boolean>(() => Boolean(error.value)),
    loading: computed<boolean>(() => status.value === 'pending'),
    refresh,
  }
}

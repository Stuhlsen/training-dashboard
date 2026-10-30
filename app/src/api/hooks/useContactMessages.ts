/* ============================================================
   API/HOOKS/USECONTACTMESSAGES.TS — Admin-Liste der Kontaktnachrichten
   (Settings, Fahrplan 42 E4b). Nur für Admins sinnvoll: RLS liefert allen
   anderen eine leere Liste. Muster wie useAccountDeletionRequest.ts.
   ============================================================ */

import { useCallback } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { deleteContactMessage, fetchContactMessages, type ContactMessage } from "../supabase/contact";
import { qk } from "../keys";
import { catchResult, unwrap } from "../result";
import type { Result } from "../types";

export function useContactMessages(enabled: boolean) {
  const queryClient = useQueryClient();
  const key = qk.contactMessages();

  const query = useQuery({
    queryKey: key,
    enabled,
    queryFn: async (): Promise<ContactMessage[]> => unwrap(await fetchContactMessages()).messages,
  });

  const mutation = useMutation({
    mutationFn: async (id: string) => unwrap(await deleteContactMessage(id)),
    onSuccess: (_data, id) => {
      queryClient.setQueryData<ContactMessage[]>(key, (old) => (old ?? []).filter((m) => m.id !== id));
    },
  });

  const remove = useCallback(
    async (id: string): Promise<Result> => catchResult(() => mutation.mutateAsync(id)),
    [mutation],
  );

  return {
    messages: query.data ?? [],
    isLoading: query.isLoading,
    error: query.error,
    remove,
    isRemoving: mutation.isPending,
  };
}

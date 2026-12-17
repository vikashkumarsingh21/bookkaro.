'use client';

import { useCallback } from 'react';
import { callDomainApi } from '../../lib/api-client';
import { createSupabaseBrowserClient } from '../../lib/supabase/client';

export function useAdminApi() {
  const request = useCallback(
    async <T>(
      path: string,
      options: {
        method?: 'GET' | 'POST' | 'PATCH' | 'PUT';
        body?: unknown;
        idempotencyKey?: string;
      } = {},
    ) => {
      const session = await createSupabaseBrowserClient()?.auth.getSession();
      const accessToken = session?.data.session?.access_token;
      return callDomainApi<T>(path, { ...options, accessToken });
    },
    [],
  );

  return { request };
}

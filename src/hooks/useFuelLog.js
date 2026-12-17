import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchFuelLog, uploadFuelLog } from '../api/fuelLog';

export const fuelLogKey = (orgId) => ['fuel-log', orgId];

export function useFuelLog(orgId, enabled = true) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: fuelLogKey(orgId),
    queryFn: () => fetchFuelLog(orgId),
    enabled: Boolean(orgId && enabled),
    staleTime: 60_000,
  });
  const upload = useMutation({
    mutationFn: (data) => uploadFuelLog(orgId, data),
    onSuccess: (data) => queryClient.setQueryData(fuelLogKey(orgId), data),
  });
  return {
    data: query.data ?? null,
    isLoading: query.isLoading,
    error: query.error ?? null,
    upload: upload.mutateAsync,
    saving: upload.isPending,
  };
}

import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/apiClient.js';

export function useWorkspaceMemberOptions(workspaceId, initialMembers = null) {
  const hasSeededMembers = Array.isArray(initialMembers) && initialMembers.length > 0;

  const query = useQuery({
    queryKey: ['workspace', workspaceId, 'members', { format: 'options', active: 'true' }],
    queryFn: () =>
      api.get(`/workspaces/${workspaceId}/members?format=options&active=true&limit=200`),
    enabled: Boolean(workspaceId) && !hasSeededMembers,
    staleTime: 60 * 1000,
  });

  return hasSeededMembers ? initialMembers : (query.data?.members ?? []);
}

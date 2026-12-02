import { api } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useApi } from './useApi.js';

export function useMyGroups() {
  const { user } = useAuth();
  // Reloaded when another user logs in, or when a student's group changes
  const { data, loading, error, reload } = useApi(
    () => (user ? api.get('/meta/my-groups') : Promise.resolve([])),
    [user?.id, user?.groupId]
  );
  return { groups: data || [], loading, error, reload };
}

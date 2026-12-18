import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/apiClient.js';
import { AuthContext } from './authContext.js';

export function AuthProvider({ children }) {
  const queryClient = useQueryClient();
  const [slowWarmup, setSlowWarmup] = useState(false);

  const meQuery = useQuery({
    queryKey: ['auth', 'me'],
    queryFn: () => api.get('/auth/me'),
    retry: false,
    staleTime: 60 * 1000,
  });

  useEffect(() => {
    if (!meQuery.isLoading) {
      setSlowWarmup(false);
      return undefined;
    }
    const timer = window.setTimeout(() => setSlowWarmup(true), 3000);
    return () => window.clearTimeout(timer);
  }, [meQuery.isLoading]);

  useEffect(() => {
    const handleUnauthorized = async () => {
      await queryClient.cancelQueries();
      queryClient.setQueryData(['auth', 'me'], null);
      queryClient.removeQueries({
        predicate: (query) => query.queryKey[0] !== 'auth',
      });
    };

    const handlePasswordRequired = () => {
      queryClient.invalidateQueries({ queryKey: ['auth', 'me'] });
    };

    window.addEventListener('pf:unauthorized', handleUnauthorized);
    window.addEventListener('pf:password-change-required', handlePasswordRequired);
    return () => {
      window.removeEventListener('pf:unauthorized', handleUnauthorized);
      window.removeEventListener('pf:password-change-required', handlePasswordRequired);
    };
  }, [queryClient]);

  const login = useCallback(
    async (credentials) => {
      const res = await api.post('/auth/login', credentials);
      queryClient.removeQueries({
        predicate: (query) => query.queryKey[0] !== 'auth',
      });
      await queryClient.invalidateQueries({ queryKey: ['auth', 'me'] });
      return res.user;
    },
    [queryClient]
  );

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      await queryClient.cancelQueries();
      queryClient.setQueryData(['auth', 'me'], null);
      queryClient.removeQueries({
        predicate: (query) => query.queryKey[0] !== 'auth',
      });
      queryClient.getMutationCache().clear();
    }
  }, [queryClient]);

  const refreshAuth = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ['auth', 'me'] });
  }, [queryClient]);

  const user = meQuery.data?.user ?? null;
  const workspaces = meQuery.data?.workspaces ?? [];

  return (
    <AuthContext.Provider
      value={{
        user,
        workspaces,
        isLoading: meQuery.isLoading,
        slowWarmup,
        isAuthenticated: Boolean(user),
        login,
        logout,
        refreshAuth,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

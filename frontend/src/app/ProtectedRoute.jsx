import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../app/authContext.js';
import { LoadingSkeleton } from '../components/StateViews.jsx';

export function ProtectedRoute() {
  const { isAuthenticated, isLoading, slowWarmup, user } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="mx-auto max-w-md px-6 py-16">
        <LoadingSkeleton rows={4} />
        {slowWarmup && (
          <p className="mt-4 text-center text-[13px] text-ink-muted">
            Waking up API server — free-tier cold start can take a few seconds...
          </p>
        )}
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (user?.mustChangePassword && location.pathname !== '/settings/profile') {
    return <Navigate to="/settings/profile#password" replace />;
  }

  return <Outlet />;
}

export function RootRedirect() {
  const { isAuthenticated, workspaces, isLoading, slowWarmup, user } = useAuth();

  if (isLoading) {
    return (
      <div className="mx-auto max-w-md px-6 py-16">
        <LoadingSkeleton rows={3} />
        {slowWarmup && (
          <p className="mt-4 text-center text-[13px] text-ink-muted">
            Connecting to ProjectFlow server...
          </p>
        )}
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (user?.mustChangePassword) {
    return <Navigate to="/settings/profile#password" replace />;
  }

  if (workspaces.length > 0) {
    return <Navigate to={`/w/${workspaces[0].slug}/dashboard`} replace />;
  }

  return <Navigate to="/onboarding" replace />;
}

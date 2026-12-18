import { ArrowLeft, FileQuestion, ShieldAlert } from 'lucide-react';
import { useContext } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { WorkspaceContext } from '../app/workspaceContext.js';
import { Button } from '../components/Button.jsx';
import { ThemeToggle } from '../components/ThemeToggle.jsx';

export function NotFoundPage({
  title = 'Page not found',
  message = 'The page you requested could not be found.',
}) {
  const navigate = useNavigate();
  const workspaceCtx = useContext(WorkspaceContext);
  const inWorkspaceShell = Boolean(workspaceCtx);
  const homePath = workspaceCtx?.workspace?.slug
    ? `/w/${workspaceCtx.workspace.slug}/dashboard`
    : '/';
  const Wrapper = inWorkspaceShell ? 'div' : 'main';

  return (
    <Wrapper className="relative flex min-h-[70vh] items-center justify-center px-4 py-12">
      {!inWorkspaceShell && (
        <div className="absolute top-4 right-4">
          <ThemeToggle />
        </div>
      )}
      <div className="w-full max-w-md rounded-xl border border-line bg-surface p-7 text-center shadow-2xs">
        <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-rail text-ink-muted">
          <FileQuestion className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="font-mono-tabular text-[12px] font-semibold text-ink-muted">404</div>
        <h1 className="mt-1 text-[18px] font-semibold text-ink">{title}</h1>
        <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-2">{message}</p>
        <div className="mt-5 flex justify-center gap-2">
          <Button variant="ghost" size="sm" onClick={() => navigate(-1)}>
            <ArrowLeft className="h-3.5 w-3.5" />
            Go back
          </Button>
          <Link to={homePath}>
            <Button variant="secondary" size="sm">
              Return to workspace
            </Button>
          </Link>
        </div>
      </div>
    </Wrapper>
  );
}

export function ForbiddenPage({
  message = 'You do not have permission to view this resource.',
}) {
  const navigate = useNavigate();
  const workspaceCtx = useContext(WorkspaceContext);
  const inWorkspaceShell = Boolean(workspaceCtx);
  const homePath = workspaceCtx?.workspace?.slug
    ? `/w/${workspaceCtx.workspace.slug}/dashboard`
    : '/';
  const Wrapper = inWorkspaceShell ? 'div' : 'main';

  return (
    <Wrapper className="relative flex min-h-[70vh] items-center justify-center px-4 py-12">
      {!inWorkspaceShell && (
        <div className="absolute top-4 right-4">
          <ThemeToggle />
        </div>
      )}
      <div className="w-full max-w-md rounded-xl border border-line bg-surface p-7 text-center shadow-2xs">
        <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-red-50 text-danger-ink dark:bg-red-950/60">
          <ShieldAlert className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="font-mono-tabular text-[12px] font-semibold text-danger-ink">403</div>
        <h1 className="mt-1 text-[18px] font-semibold text-ink">Access restricted</h1>
        <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-2">{message}</p>
        <div className="mt-5 flex justify-center gap-2">
          <Button variant="ghost" size="sm" onClick={() => navigate(-1)}>
            <ArrowLeft className="h-3.5 w-3.5" />
            Go back
          </Button>
          <Link to={homePath}>
            <Button variant="secondary" size="sm">
              Back to dashboard
            </Button>
          </Link>
        </div>
      </div>
    </Wrapper>
  );
}

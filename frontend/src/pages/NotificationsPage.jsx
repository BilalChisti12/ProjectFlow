import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, Check, CheckCheck } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useWorkspace } from '../app/workspaceContext.js';
import { Button } from '../components/Button.jsx';
import { PageHeader } from '../components/PageHeader.jsx';
import { PaginationControls } from '../components/PaginationControls.jsx';
import { EmptyState, ErrorRetry, LoadingSkeleton } from '../components/StateViews.jsx';
import { NOTIFICATION_TYPE_META } from '../constants/enums.js';
import { api, getErrorMessage } from '../lib/apiClient.js';
import { formatRelativeTime } from '../lib/formatters.js';
import { invalidateNotifications } from '../lib/queryInvalidation.js';

export function NotificationsPage() {
  const { workspace, workspaceId } = useWorkspace();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(1);

  const notificationsQuery = useQuery({
    queryKey: ['workspace', workspaceId, 'notifications', { unreadOnly, page }],
    queryFn: () =>
      api.get(
        `/workspaces/${workspaceId}/notifications?limit=40&page=${page}${
          unreadOnly ? '&unreadOnly=true' : ''
        }`
      ),
    enabled: Boolean(workspaceId),
  });

  const markReadMutation = useMutation({
    mutationFn: (id) =>
      api.patch(`/workspaces/${workspaceId}/notifications/${id}/read`),
    onSuccess: () => {
      invalidateNotifications(queryClient, workspaceId);
    },
  });

  const markAllMutation = useMutation({
    mutationFn: () => api.post(`/workspaces/${workspaceId}/notifications/read-all`),
    onSuccess: () => {
      invalidateNotifications(queryClient, workspaceId);
    },
  });

  const notifications = notificationsQuery.data?.notifications ?? [];
  const unreadCount = notificationsQuery.data?.unreadCount ?? 0;
  const meta = notificationsQuery.data?.meta;

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-7 md:px-8">
      <PageHeader
        title="Notifications"
        description="Assignments, review updates, approaching deadlines, and announcements."
        actions={
          <>
            <Button
              variant={unreadOnly ? 'primary' : 'secondary'}
              size="sm"
              aria-pressed={unreadOnly}
              onClick={() => {
                setUnreadOnly((v) => !v);
                setPage(1);
              }}
            >
              {unreadOnly ? 'Showing Unread' : `Unread (${unreadCount})`}
            </Button>
            {unreadCount > 0 && (
              <Button
                variant="secondary"
                size="sm"
                loading={markAllMutation.isPending}
                onClick={() => markAllMutation.mutate()}
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark all read
              </Button>
            )}
          </>
        }
      />

      {notificationsQuery.isLoading ? (
        <LoadingSkeleton rows={5} />
      ) : notificationsQuery.isError ? (
        <ErrorRetry
          message={getErrorMessage(notificationsQuery.error)}
          onRetry={() => notificationsQuery.refetch()}
        />
      ) : notifications.length === 0 ? (
        <EmptyState
          icon={Bell}
          title={unreadOnly ? 'No unread notifications' : 'No notifications yet'}
          description={
            unreadOnly
              ? 'You have read all recent notifications in this workspace.'
              : 'You will see task assignments, review decisions, and deadline alerts here.'
          }
          action={
            unreadOnly ? (
              <Button variant="secondary" size="sm" onClick={() => setUnreadOnly(false)}>
                Show all notifications
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
          {notifications.map((n) => {
            const typeMeta = NOTIFICATION_TYPE_META[n.type] || {
              label: 'Notification',
              bg: 'bg-rail',
              text: 'text-ink-2',
            };

            const isInteractive = !n.isRead || Boolean(n.link);
            const content = (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  {!n.isRead && (
                    <span
                      className="h-2 w-2 shrink-0 rounded-full bg-accent-btn"
                      aria-label="Unread"
                    />
                  )}
                  <span className="text-[13.5px] font-semibold text-ink">
                    {n.title}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10.5px] font-medium ${typeMeta.bg} ${typeMeta.text}`}
                  >
                    {typeMeta.label}
                  </span>
                </div>
                <p className="mt-1 text-[13px] text-ink-2">{n.message}</p>
                <div className="mt-1 text-[11.5px] text-ink-muted">
                  {formatRelativeTime(n.createdAt)}
                </div>
              </>
            );

            return (
              <div
                key={n._id}
                className={`flex items-start justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-subtle ${
                  !n.isRead ? 'bg-accent-soft/45' : ''
                }`}
              >
                {isInteractive ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (!n.isRead) markReadMutation.mutate(n._id);
                      if (n.link) {
                        navigate(`/w/${workspace.slug}/${n.link}`);
                      }
                    }}
                    className="min-w-0 flex-1 text-left"
                  >
                    {content}
                  </button>
                ) : (
                  <div className="min-w-0 flex-1 text-left">{content}</div>
                )}

                {!n.isRead && (
                  <button
                    type="button"
                    onClick={() => markReadMutation.mutate(n._id)}
                    title="Mark as read"
                    aria-label={`Mark "${n.title}" as read`}
                    className="rounded-md p-2 text-ink-muted transition-colors hover:bg-hover hover:text-accent"
                  >
                    <Check className="h-4 w-4" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      <PaginationControls meta={meta} page={page} onPageChange={setPage} />
    </div>
  );
}

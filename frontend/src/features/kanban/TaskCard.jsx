import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { AlertTriangle, Calendar, GripVertical } from 'lucide-react';
import { Avatar } from '../../components/Avatar.jsx';
import { TASK_PRIORITIES, TASK_PRIORITY_META, TASK_STATUSES, TASK_STATUS_META } from '../../constants/enums.js';
import { formatShortDate, isOverdue } from '../../lib/formatters.js';

export function TaskCard({
  task,
  onOpen,
  onStatusChange,
  userRole = 'MEMBER',
  disabled = false,
  isOverlay = false,
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: task._id,
    data: { task },
    disabled: disabled || isOverlay,
  });

  const style = isOverlay
    ? undefined
    : {
        transform: CSS.Transform.toString(transform),
        transition,
      };

  const overdue = isOverdue(task.dueDate, task.status);
  const selectableStatuses =
    userRole === 'MEMBER'
      ? TASK_STATUSES.filter((s) => s !== 'COMPLETED' || task.status === 'COMPLETED')
      : TASK_STATUSES;
  const priorityMeta =
    TASK_PRIORITY_META[TASK_PRIORITIES.includes(task.priority) ? task.priority : 'MEDIUM'];

  return (
    <div
      ref={isOverlay ? undefined : setNodeRef}
      style={style}
      className={`group rounded-lg border border-line bg-surface p-3 transition-all hover:border-border-hover hover:shadow-2xs ${
        isDragging ? 'opacity-40' : ''
      } ${isOverlay ? 'shadow-lg ring-2 ring-accent/25' : ''}`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          {!disabled && (
            <button
              type="button"
              {...attributes}
              {...listeners}
              aria-label={`Drag ${task.taskKey}`}
              className="cursor-grab rounded p-1 text-ink-2 opacity-85 transition-all group-hover:opacity-100 hover:bg-rail hover:text-ink focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent active:cursor-grabbing"
            >
              <GripVertical className="h-3.5 w-3.5" />
            </button>
          )}
          <span className="font-mono-tabular text-[11.5px] font-medium text-ink-muted">
            {task.taskKey}
          </span>
          {task.parentTaskId && (
            <span className="rounded bg-rail px-1.5 py-0.5 text-[10.5px] font-medium text-ink-2">
              Subtask
            </span>
          )}
        </div>

        <span className={`inline-flex shrink-0 items-center gap-1 text-[11px] font-medium ${priorityMeta.color}`}>
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: priorityMeta.dot }}
            aria-hidden="true"
          />
          {priorityMeta.label}
        </span>
      </div>

      <button
        type="button"
        title={task.title}
        onClick={() => onOpen(task._id)}
        className="mt-2 line-clamp-2 block w-full text-left text-[13.5px] font-medium leading-snug text-ink transition-colors hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded"
      >
        {task.title}
      </button>

      {task.status === 'BLOCKED' && task.blockedReason && (
        <div
          title={task.blockedReason}
          className="mt-2 flex items-start gap-1.5 rounded-md bg-red-50/80 dark:bg-red-950/50 px-2 py-1 text-[11px] text-red-800 dark:text-red-300"
        >
          <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
          <span className="line-clamp-1">{task.blockedReason}</span>
        </div>
      )}

      {typeof task.progress === 'number' && task.progress > 0 && task.progress < 100 && (
        <div className="mt-2.5 flex items-center gap-2">
          <div className="h-1 flex-1 overflow-hidden rounded-full bg-line">
            <div
              className="h-full rounded-full bg-accent-btn"
              style={{ width: `${task.progress}%` }}
            />
          </div>
          <span className="tabular-nums text-[10.5px] font-medium text-ink-muted">
            {task.progress}%
          </span>
        </div>
      )}

      <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-line-subtle pt-2">
        <div className="flex min-w-0 items-center gap-2">
          {task.assigneeId ? (
            <Avatar
              name={task.assigneeId.name}
              color={task.assigneeId.avatarColor}
              size="xs"
            />
          ) : (
            <span className="text-[11px] text-ink-muted">Unassigned</span>
          )}
          {task.dueDate ? (
            <span
              className={`tabular-nums inline-flex items-center gap-1 text-[11px] ${
                overdue ? 'font-medium text-danger-ink' : 'text-ink-muted'
              }`}
            >
              <Calendar className="h-3 w-3 shrink-0" aria-hidden="true" />
              {formatShortDate(task.dueDate)}
            </span>
          ) : null}
        </div>

        {!isOverlay && !disabled && (
          <select
            aria-label={`Change status for ${task.taskKey}`}
            value={task.status}
            onChange={(e) => onStatusChange(task, e.target.value)}
            className="max-w-[122px] rounded border border-line-strong bg-canvas px-1.5 py-0.5 text-[11.5px] font-medium text-ink transition-colors hover:border-border-hover focus:border-accent focus:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/25"
          >
            {selectableStatuses.map((st) => (
              <option key={st} value={st}>
                {TASK_STATUS_META[st].label}
              </option>
            ))}
          </select>
        )}
      </div>
    </div>
  );
}

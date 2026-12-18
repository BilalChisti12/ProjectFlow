import { useDroppable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { Plus } from 'lucide-react';
import { TASK_STATUS_META } from '../../constants/enums.js';
import { TaskCard } from './TaskCard.jsx';

export function KanbanColumn({
  status,
  tasks,
  onOpenTask,
  onStatusChange,
  onQuickCreate,
  userRole = 'MEMBER',
  canQuickCreate = false,
  disabled = false,
}) {
  const canDropHere = !disabled && !(userRole === 'MEMBER' && status === 'COMPLETED');
  const { setNodeRef, isOver } = useDroppable({
    id: status,
    disabled: !canDropHere,
  });

  const meta = TASK_STATUS_META[status];

  return (
    <section
      ref={setNodeRef}
      aria-label={`${meta.label} column`}
      className={`flex min-h-[460px] min-w-[268px] flex-col rounded-lg border transition-colors ${
        isOver && canDropHere
          ? 'border-accent bg-accent-soft/50 ring-1 ring-accent/20'
          : 'border-line bg-rail/85'
      }`}
    >
      <div className="flex items-center justify-between border-b border-line px-3 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ backgroundColor: meta.dot }}
            aria-hidden="true"
          />
          <h2 title={meta.label} className="truncate text-[12.5px] font-semibold text-ink">
            {meta.label}
          </h2>
          <span className="tabular-nums shrink-0 text-[12px] font-medium text-ink-muted">
            {tasks.length}
          </span>
        </div>

        {!disabled && canQuickCreate && status !== 'COMPLETED' && (
          <button
            type="button"
            onClick={() => onQuickCreate(status)}
            aria-label={`Add task to ${meta.label}`}
            className="rounded-md p-1.5 text-ink-muted transition-colors hover:bg-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <SortableContext
        items={tasks.map((t) => t._id)}
        strategy={verticalListSortingStrategy}
      >
        <div className="flex flex-1 flex-col gap-2 p-2.5">
          {tasks.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-md border border-dashed border-line-strong/70 px-3 py-8 text-center">
              <span className="text-[12px] text-ink-subtle">No tasks in {meta.label}</span>
              {!disabled && canQuickCreate && status !== 'COMPLETED' && (
                <button
                  type="button"
                  onClick={() => onQuickCreate(status)}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] font-medium text-accent hover:bg-accent-soft"
                >
                  <Plus className="h-3 w-3" />
                  Add task
                </button>
              )}
            </div>
          ) : (
            tasks.map((task) => (
              <TaskCard
                key={task._id}
                task={task}
                onOpen={onOpenTask}
                onStatusChange={onStatusChange}
                userRole={userRole}
                disabled={disabled}
              />
            ))
          )}
        </div>
      </SortableContext>
    </section>
  );
}

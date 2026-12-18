import { Activity } from '../models/Activity.js';

export async function recordActivity({
  workspaceId,
  projectId = null,
  taskId = null,
  actor,
  action,
  summary,
  metadata = {},
}) {
  if (!actor?._id || !actor?.name) return null;

  return Activity.create({
    workspaceId,
    projectId,
    taskId,
    actorId: actor._id,
    actorName: actor.name,
    action,
    summary: String(summary).slice(0, 240),
    metadata,
  });
}

import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { Notification } from '../models/Notification.js';
import { Task } from '../models/Task.js';
import { User } from '../models/User.js';
import { Workspace } from '../models/Workspace.js';
import { cacheGet, cacheSet } from './cache.service.js';

export async function createNotification({
  workspaceId,
  recipientId,
  actorId = null,
  type,
  title,
  message,
  entityType = 'TASK',
  entityId = null,
  link = '',
  dedupeKey = null,
  prefKey = null,
}) {
  if (!recipientId) return null;
  if (actorId && String(recipientId) === String(actorId)) return null;

  const recipient = await User.findById(recipientId)
    .select('isActive notificationPreferences')
    .lean();

  if (!recipient || recipient.isActive === false) return null;
  if (prefKey && recipient.notificationPreferences?.[prefKey] === false) {
    return null;
  }

  try {
    return await Notification.create({
      workspaceId,
      recipientId,
      actorId,
      type,
      title: String(title).slice(0, 140),
      message: String(message).slice(0, 400),
      entityType,
      entityId,
      link,
      dedupeKey,
    });
  } catch (err) {
    if (err?.code === 11000) return null;
    throw err;
  }
}

export async function notifyMany({
  workspaceId,
  recipientIds = [],
  actorId = null,
  type,
  title,
  message,
  entityType = 'TASK',
  entityId = null,
  link = '',
  prefKey = null,
}) {
  const actorStr = actorId ? String(actorId) : null;
  const uniqueIds = [
    ...new Set(
      recipientIds
        .filter(Boolean)
        .map(String)
        .filter((id) => !actorStr || id !== actorStr)
    ),
  ];

  if (uniqueIds.length === 0) return [];

  const users = await User.find({
    _id: { $in: uniqueIds },
    isActive: { $ne: false },
  })
    .select('_id notificationPreferences')
    .lean();

  const eligibleUsers = users.filter(
    (u) => !prefKey || u.notificationPreferences?.[prefKey] !== false
  );

  if (eligibleUsers.length === 0) return [];

  const safeTitle = String(title).slice(0, 140);
  const safeMessage = String(message).slice(0, 400);

  const docs = eligibleUsers.map((u) => ({
    workspaceId,
    recipientId: u._id,
    actorId,
    type,
    title: safeTitle,
    message: safeMessage,
    entityType,
    entityId,
    link,
    dedupeKey: null,
  }));

  try {
    return await Notification.insertMany(docs, { ordered: false });
  } catch (err) {
    if (err?.code === 11000 || err?.writeErrors) {
      return [];
    }
    throw err;
  }
}

export async function listUserNotifications(
  workspaceId,
  userId,
  { unreadOnly = false, limit = 40, page = 1 } = {}
) {
  const safePage = Math.max(1, Number(page) || 1);
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 40));
  const skip = (safePage - 1) * safeLimit;

  const filter = { workspaceId, recipientId: userId };
  if (unreadOnly) filter.isRead = false;

  const [notifications, total, unreadCount] = await Promise.all([
    Notification.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(safeLimit)
      .populate('actorId', '_id name avatarColor')
      .lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments({
      workspaceId,
      recipientId: userId,
      isRead: false,
    }),
  ]);

  return {
    notifications,
    unreadCount,
    meta: {
      total,
      page: safePage,
      limit: safeLimit,
      totalPages: Math.max(1, Math.ceil(total / safeLimit)),
    },
  };
}

export async function markNotificationRead(workspaceId, userId, notificationId) {
  const updated = await Notification.findOneAndUpdate(
    { _id: notificationId, workspaceId, recipientId: userId },
    { $set: { isRead: true } },
    { new: true }
  ).lean();

  return updated;
}

export async function markAllNotificationsRead(workspaceId, userId) {
  await Notification.updateMany(
    { workspaceId, recipientId: userId, isRead: false },
    { $set: { isRead: true } }
  );
  return { ok: true };
}

async function insertDeadlineBatch(workspaceId, tasks, recipientPrefMap, now, dateStamp) {
  if (tasks.length === 0) return 0;

  const docs = [];
  for (const task of tasks) {
    const uid = String(task.assigneeId);
    if (!recipientPrefMap.has(uid)) continue;
    if (recipientPrefMap.get(uid) === false) continue;

    const isPastDue = new Date(task.dueDate).getTime() < now.getTime();
    docs.push({
      workspaceId,
      recipientId: task.assigneeId,
      actorId: null,
      type: isPastDue ? 'TASK_OVERDUE' : 'DEADLINE_APPROACHING',
      title: (isPastDue ? `Task overdue: ${task.taskKey}` : `Due within 24h: ${task.taskKey}`).slice(0, 140),
      message: (isPastDue
        ? `"${task.title}" is past its due date.`
        : `"${task.title}" is due within 24 hours.`).slice(0, 400),
      entityType: 'TASK',
      entityId: task._id,
      link: `projects/${task.projectId}/board?task=${task._id}`,
      dedupeKey: `${isPastDue ? 'overdue' : 'due-24h'}:${task._id}:${dateStamp}`,
    });
  }

  if (docs.length === 0) return 0;

  try {
    const inserted = await Notification.insertMany(docs, { ordered: false });
    return inserted.length;
  } catch (err) {
    if (err?.code === 11000 || err?.writeErrors) {
      return err?.insertedDocs?.length || 0;
    }
    throw err;
  }
}

export async function syncDeadlineNotifications(workspaceId, userId) {
  const user = await User.findById(userId)
    .select('isActive notificationPreferences.deadlineReminder')
    .lean();
  if (!user || user.isActive === false || user.notificationPreferences?.deadlineReminder === false) {
    return 0;
  }

  const now = new Date();
  const lookaheadMs = env.DEADLINE_LOOKAHEAD_HOURS * 60 * 60 * 1000;
  const nextWindow = new Date(now.getTime() + lookaheadMs);
  const dateStamp = now.toISOString().slice(0, 10);

  const urgentTasks = await Task.find({
    workspaceId,
    assigneeId: userId,
    status: { $ne: 'COMPLETED' },
    dueDate: { $ne: null, $lte: nextWindow },
  })
    .select('_id projectId taskKey title dueDate assigneeId')
    .limit(50)
    .lean();

  const prefMap = new Map([[String(userId), true]]);
  return insertDeadlineBatch(workspaceId, urgentTasks, prefMap, now, dateStamp);
}

export async function syncDeadlineNotificationsIfStale(workspaceId, userId) {
  if (!env.isTest) {
    const cacheKey = `${env.REDIS_PREFIX}dl_sync:${workspaceId}:${userId}`;
    const recentlySynced = await cacheGet(cacheKey);
    if (recentlySynced) return;
    await cacheSet(cacheKey, 1, env.DEADLINE_SYNC_COOLDOWN_MINUTES * 60);
  }

  await syncDeadlineNotifications(workspaceId, userId);
}

export async function syncAllDeadlineNotifications() {
  const now = new Date();
  const lookaheadMs = env.DEADLINE_LOOKAHEAD_HOURS * 60 * 60 * 1000;
  const nextWindow = new Date(now.getTime() + lookaheadMs);
  const dateStamp = now.toISOString().slice(0, 10);

  let workspacesScanned = 0;
  let created = 0;

  const cursor = Workspace.find({}).select('_id').lean().cursor();
  for await (const ws of cursor) {
    workspacesScanned += 1;
    let lastTaskId = null;

    while (true) {
      const taskQuery = {
        workspaceId: ws._id,
        assigneeId: { $ne: null },
        status: { $ne: 'COMPLETED' },
        dueDate: { $ne: null, $lte: nextWindow },
      };
      if (lastTaskId) taskQuery._id = { $gt: lastTaskId };

      const chunk = await Task.find(taskQuery)
        .sort({ _id: 1 })
        .limit(500)
        .select('_id projectId taskKey title dueDate assigneeId')
        .lean();

      if (chunk.length === 0) break;
      lastTaskId = chunk[chunk.length - 1]._id;

      const userIds = [...new Set(chunk.map((t) => String(t.assigneeId)))];
      const users = await User.find({
        _id: { $in: userIds },
        isActive: { $ne: false },
      })
        .select('_id notificationPreferences.deadlineReminder')
        .lean();

      const prefMap = new Map(
        users.map((u) => [String(u._id), u.notificationPreferences?.deadlineReminder !== false])
      );

      created += await insertDeadlineBatch(ws._id, chunk, prefMap, now, dateStamp);
    }
  }

  logger.info('Completed workspace deadline notification sweep', {
    workspacesScanned,
    created,
  });

  return { workspacesScanned, created };
}

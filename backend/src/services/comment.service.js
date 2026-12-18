import { Comment } from '../models/Comment.js';
import { Task } from '../models/Task.js';
import { AppError } from '../utils/AppError.js';
import { assertTaskAccess, getProjectRoleForUser } from './access.service.js';
import { recordActivity } from './activity.service.js';
import { notifyMany } from './notification.service.js';

const USER_PUBLIC_FIELDS = '_id name email jobTitle department avatarColor';

export async function createComment(
  workspaceId,
  membership,
  taskId,
  actor,
  { body, parentCommentId = null }
) {
  const task = await Task.findOne({ _id: taskId, workspaceId })
    .select('_id workspaceId projectId taskKey title assigneeId reporterId teamId')
    .lean();

  if (!task) {
    throw new AppError('Task not found', 404, 'TASK_NOT_FOUND');
  }

  await assertTaskAccess(workspaceId, membership, task);

  let parentCommentAuthorId = null;
  if (parentCommentId) {
    const parentComment = await Comment.findOne({
      _id: parentCommentId,
      workspaceId,
      taskId: task._id,
    })
      .select('authorId parentCommentId')
      .lean();
    if (!parentComment) {
      throw new AppError('Parent comment not found on this task', 404, 'COMMENT_NOT_FOUND');
    }
    if (parentComment.parentCommentId) {
      throw new AppError(
        'Replies are limited to a single nesting level',
        400,
        'NESTED_REPLY_NOT_ALLOWED'
      );
    }
    parentCommentAuthorId = parentComment.authorId;
  }

  const comment = await Comment.create({
    workspaceId,
    projectId: task.projectId,
    taskId: task._id,
    parentCommentId,
    authorId: actor._id,
    body,
  });

  await recordActivity({
    workspaceId,
    projectId: task.projectId,
    taskId: task._id,
    actor,
    action: 'COMMENT_ADDED',
    summary: `commented on ${task.taskKey}`,
    metadata: { commentId: comment._id },
  });

  await notifyMany({
    workspaceId,
    recipientIds: [task.assigneeId, task.reporterId, parentCommentAuthorId],
    actorId: actor._id,
    type: 'COMMENT_ADDED',
    title: `New comment on ${task.taskKey}`,
    message: `${actor.name} commented on "${task.title}".`,
    entityType: 'TASK',
    entityId: task._id,
    link: `projects/${task.projectId}/board?task=${task._id}`,
    prefKey: 'comments',
  });

  return Comment.findOne({ _id: comment._id, workspaceId })
    .populate('authorId', USER_PUBLIC_FIELDS)
    .lean();
}

export async function updateComment(workspaceId, membership, commentId, { body }) {
  const comment = await Comment.findOne({ _id: commentId, workspaceId });
  if (!comment) {
    throw new AppError('Comment not found', 404, 'COMMENT_NOT_FOUND');
  }

  const task = await Task.findOne({ _id: comment.taskId, workspaceId }).lean();
  if (!task) {
    throw new AppError('Parent task not found', 404, 'TASK_NOT_FOUND');
  }
  await assertTaskAccess(workspaceId, membership, task);

  if (String(comment.authorId) !== String(membership.userId)) {
    throw new AppError('Only the comment author can edit this comment', 403, 'FORBIDDEN');
  }

  comment.body = body;
  comment.editedAt = new Date();
  await comment.save();
  await comment.populate('authorId', USER_PUBLIC_FIELDS);

  return comment.toObject();
}

export async function deleteComment(workspaceId, membership, commentId) {
  const comment = await Comment.findOne({ _id: commentId, workspaceId }).lean();
  if (!comment) {
    throw new AppError('Comment not found', 404, 'COMMENT_NOT_FOUND');
  }

  const task = await Task.findOne({ _id: comment.taskId, workspaceId }).lean();
  if (!task) {
    throw new AppError('Parent task not found', 404, 'TASK_NOT_FOUND');
  }
  await assertTaskAccess(workspaceId, membership, task);

  const isAuthor = comment.authorId.toString() === membership.userId.toString();
  let isProjectManager = false;
  if (membership.role !== 'ADMIN' && task?.projectId) {
    const { Project } = await import('../models/Project.js');
    const projectDoc = await Project.findOne({ _id: task.projectId, workspaceId }).lean();
    if (projectDoc) {
      const pRole = await getProjectRoleForUser(workspaceId, membership, projectDoc);
      isProjectManager = pRole === 'PROJECT_MANAGER';
    }
  }
  const isPrivileged = membership.role === 'ADMIN' || isProjectManager;

  if (!isPrivileged && !isAuthor) {
    throw new AppError(
      'You do not have permission to delete this comment',
      403,
      'FORBIDDEN'
    );
  }

  await Comment.deleteOne({ _id: comment._id, workspaceId });
  await Comment.deleteMany({ workspaceId, parentCommentId: comment._id });
  return { deleted: true };
}

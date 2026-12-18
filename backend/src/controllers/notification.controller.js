import * as notificationService from '../services/notification.service.js';
import { AppError } from '../utils/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const listNotifications = asyncHandler(async (req, res) => {
  await notificationService.syncDeadlineNotificationsIfStale(
    req.membership.workspaceId,
    req.user._id
  );
  const result = await notificationService.listUserNotifications(
    req.membership.workspaceId,
    req.user._id,
    {
      unreadOnly: req.query.unreadOnly === 'true',
      limit: req.query.limit,
      page: req.query.page,
    }
  );
  res.status(200).json(result);
});

export const markRead = asyncHandler(async (req, res) => {
  const notification = await notificationService.markNotificationRead(
    req.membership.workspaceId,
    req.user._id,
    req.params.notificationId
  );
  if (!notification) {
    throw new AppError('Notification not found', 404, 'NOTIFICATION_NOT_FOUND');
  }
  res.status(200).json({ notification });
});

export const markAllRead = asyncHandler(async (req, res) => {
  const result = await notificationService.markAllNotificationsRead(
    req.membership.workspaceId,
    req.user._id
  );
  res.status(200).json(result);
});

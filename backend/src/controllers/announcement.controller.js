import * as announcementService from '../services/announcement.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const listAnnouncements = asyncHandler(async (req, res) => {
  const result = await announcementService.listAnnouncements(
    req.membership.workspaceId,
    req.membership,
    req.query
  );
  res.status(200).json(result);
});

export const createAnnouncement = asyncHandler(async (req, res) => {
  const announcement = await announcementService.createAnnouncement(
    req.membership.workspaceId,
    req.membership,
    req.user,
    req.body
  );
  res.status(201).json({ announcement });
});

export const deleteAnnouncement = asyncHandler(async (req, res) => {
  const result = await announcementService.deleteAnnouncement(
    req.membership.workspaceId,
    req.membership,
    req.params.announcementId
  );
  res.status(200).json(result);
});

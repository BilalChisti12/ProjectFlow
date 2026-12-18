import * as commentService from '../services/comment.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const createComment = asyncHandler(async (req, res) => {
  const comment = await commentService.createComment(
    req.membership.workspaceId,
    req.membership,
    req.params.taskId,
    req.user,
    req.body
  );
  res.status(201).json({ comment });
});

export const updateComment = asyncHandler(async (req, res) => {
  const comment = await commentService.updateComment(
    req.membership.workspaceId,
    req.membership,
    req.params.commentId,
    req.body
  );
  res.status(200).json({ comment });
});

export const deleteComment = asyncHandler(async (req, res) => {
  const result = await commentService.deleteComment(
    req.membership.workspaceId,
    req.membership,
    req.params.commentId
  );
  res.status(200).json(result);
});

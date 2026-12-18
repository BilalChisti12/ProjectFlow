import * as resourceRequestService from '../services/resourceRequest.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const listRequests = asyncHandler(async (req, res) => {
  const result = await resourceRequestService.listResourceRequests(
    req.membership.workspaceId,
    req.membership,
    req.query
  );
  res.status(200).json(result);
});

export const createRequest = asyncHandler(async (req, res) => {
  const requestDoc = await resourceRequestService.createResourceRequest(
    req.membership.workspaceId,
    req.membership,
    req.user,
    req.body
  );
  res.status(201).json({ request: requestDoc });
});

export const resolveRequest = asyncHandler(async (req, res) => {
  const requestDoc = await resourceRequestService.resolveResourceRequest(
    req.membership.workspaceId,
    req.membership,
    req.user,
    req.params.requestId,
    req.body
  );
  res.status(200).json({ request: requestDoc });
});

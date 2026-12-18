import { Router } from 'express';
import { ADMIN_ONLY } from '../constants/permissions.js';
import * as teamController from '../controllers/team.controller.js';
import { requireRole } from '../middleware/role.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { requireWorkspaceMember } from '../middleware/workspace.middleware.js';
import {
  createTeamSchema,
  teamIdParamsSchema,
  teamMemberBodySchema,
  teamMemberParamsSchema,
  updateTeamSchema,
} from '../validators/team.validator.js';
import { workspaceIdParamsSchema } from '../validators/workspace.validator.js';

const router = Router({ mergeParams: true });

router.use(requireWorkspaceMember);

router.get(
  '/',
  validate({ params: workspaceIdParamsSchema }),
  teamController.listTeams
);

router.post(
  '/',
  requireRole(...ADMIN_ONLY),
  validate({ params: workspaceIdParamsSchema, body: createTeamSchema }),
  teamController.createTeam
);

router.get(
  '/:teamId',
  validate({ params: teamIdParamsSchema }),
  teamController.getTeam
);

router.patch(
  '/:teamId',
  validate({ params: teamIdParamsSchema, body: updateTeamSchema }),
  teamController.updateTeam
);

router.post(
  '/:teamId/members',
  validate({ params: teamIdParamsSchema, body: teamMemberBodySchema }),
  teamController.addTeamMember
);

router.delete(
  '/:teamId/members/:userId',
  validate({ params: teamMemberParamsSchema }),
  teamController.removeTeamMember
);

router.delete(
  '/:teamId',
  requireRole(...ADMIN_ONLY),
  validate({ params: teamIdParamsSchema }),
  teamController.deleteTeam
);

export default router;

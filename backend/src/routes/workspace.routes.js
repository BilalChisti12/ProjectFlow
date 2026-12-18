import { Router } from 'express';
import { ADMIN_ONLY, PERMISSIONS } from '../constants/permissions.js';
import * as workspaceController from '../controllers/workspace.controller.js';
import { requirePermission } from '../middleware/permission.middleware.js';
import { requireRole } from '../middleware/role.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { requireWorkspaceMember } from '../middleware/workspace.middleware.js';
import {
  addMemberSchema,
  createEmployeeSchema,
  createWorkspaceSchema,
  deleteWorkspaceSchema,
  listMembersQuerySchema,
  memberIdParamsSchema,
  updateEmployeeSchema,
  updateMemberRoleSchema,
  updateWorkspaceSchema,
  workspaceIdParamsSchema,
  workspaceSlugParamsSchema,
} from '../validators/workspace.validator.js';
import announcementRoutes from './announcement.routes.js';
import attachmentRoutes from './attachment.routes.js';
import commentRoutes from './comment.routes.js';
import dashboardRoutes from './dashboard.routes.js';
import milestoneRoutes from './milestone.routes.js';
import notificationRoutes from './notification.routes.js';
import projectRoutes from './project.routes.js';
import reportRoutes from './report.routes.js';
import resourceRequestRoutes from './resourceRequest.routes.js';
import taskRoutes from './task.routes.js';
import teamRoutes from './team.routes.js';

const router = Router();

router.get('/', workspaceController.listWorkspaces);

router.post(
  '/',
  validate({ body: createWorkspaceSchema }),
  workspaceController.createWorkspace
);

router.get(
  '/by-slug/:slug',
  validate({ params: workspaceSlugParamsSchema }),
  workspaceController.getBySlug
);

router.patch(
  '/:workspaceId',
  requireWorkspaceMember,
  requireRole(...ADMIN_ONLY),
  validate({ params: workspaceIdParamsSchema, body: updateWorkspaceSchema }),
  workspaceController.updateWorkspace
);

router.delete(
  '/:workspaceId',
  requireWorkspaceMember,
  requireRole(...ADMIN_ONLY),
  validate({ params: workspaceIdParamsSchema, body: deleteWorkspaceSchema }),
  workspaceController.deleteWorkspace
);

router.get(
  '/:workspaceId/members',
  requireWorkspaceMember,
  validate({ params: workspaceIdParamsSchema, query: listMembersQuerySchema }),
  workspaceController.listMembers
);

router.post(
  '/:workspaceId/employees',
  requireWorkspaceMember,
  requirePermission(PERMISSIONS.USER_CREATE),
  validate({ params: workspaceIdParamsSchema, body: createEmployeeSchema }),
  workspaceController.createEmployee
);

router.get(
  '/:workspaceId/members/:memberId',
  requireWorkspaceMember,
  requireRole(...ADMIN_ONLY),
  validate({ params: memberIdParamsSchema }),
  workspaceController.getEmployeeProfile
);

router.post(
  '/:workspaceId/members',
  requireWorkspaceMember,
  requireRole(...ADMIN_ONLY),
  validate({ params: workspaceIdParamsSchema, body: addMemberSchema }),
  workspaceController.addMember
);

router.patch(
  '/:workspaceId/members/:memberId',
  requireWorkspaceMember,
  requireRole(...ADMIN_ONLY),
  validate({ params: memberIdParamsSchema, body: updateMemberRoleSchema }),
  workspaceController.updateMemberRole
);

router.patch(
  '/:workspaceId/members/:memberId/details',
  requireWorkspaceMember,
  requirePermission(PERMISSIONS.USER_UPDATE),
  validate({ params: memberIdParamsSchema, body: updateEmployeeSchema }),
  workspaceController.updateEmployee
);

router.post(
  '/:workspaceId/members/:memberId/reset-password',
  requireWorkspaceMember,
  requireRole(...ADMIN_ONLY),
  validate({ params: memberIdParamsSchema }),
  workspaceController.resetEmployeePassword
);

router.delete(
  '/:workspaceId/members/:memberId',
  requireWorkspaceMember,
  validate({ params: memberIdParamsSchema }),
  workspaceController.removeMember
);

router.use('/:workspaceId/teams', teamRoutes);
router.use('/:workspaceId/projects', projectRoutes);
router.use('/:workspaceId/milestones', milestoneRoutes);
router.use('/:workspaceId/tasks', taskRoutes);
router.use('/:workspaceId/comments', commentRoutes);
router.use('/:workspaceId/attachments', attachmentRoutes);
router.use('/:workspaceId/notifications', notificationRoutes);
router.use('/:workspaceId/announcements', announcementRoutes);
router.use('/:workspaceId/resource-requests', resourceRequestRoutes);
router.use('/:workspaceId/dashboard', dashboardRoutes);
router.use('/:workspaceId', reportRoutes);

export default router;

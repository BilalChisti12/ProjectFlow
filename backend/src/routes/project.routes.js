import { Router } from 'express';
import { ADMIN_ONLY } from '../constants/permissions.js';
import * as milestoneController from '../controllers/milestone.controller.js';
import * as projectController from '../controllers/project.controller.js';
import * as taskController from '../controllers/task.controller.js';
import { requireRole } from '../middleware/role.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import { requireWorkspaceMember } from '../middleware/workspace.middleware.js';
import { createMilestoneSchema } from '../validators/milestone.validator.js';
import {
  createProjectSchema,
  listProjectsQuerySchema,
  projectIdParamsSchema,
  updateProjectSchema,
} from '../validators/project.validator.js';
import {
  createTaskSchema,
  listTasksQuerySchema,
  projectTasksParamsSchema,
} from '../validators/task.validator.js';
import { workspaceIdParamsSchema } from '../validators/workspace.validator.js';

const router = Router({ mergeParams: true });

router.use(requireWorkspaceMember);

router.get(
  '/',
  validate({ params: workspaceIdParamsSchema, query: listProjectsQuerySchema }),
  projectController.listProjects
);

router.post(
  '/',
  requireRole(...ADMIN_ONLY),
  validate({ params: workspaceIdParamsSchema, body: createProjectSchema }),
  projectController.createProject
);

router.get(
  '/:projectId',
  validate({ params: projectIdParamsSchema }),
  projectController.getProject
);

router.patch(
  '/:projectId',
  validate({ params: projectIdParamsSchema, body: updateProjectSchema }),
  projectController.updateProject
);

router.delete(
  '/:projectId',
  requireRole(...ADMIN_ONLY),
  validate({ params: projectIdParamsSchema }),
  projectController.deleteProject
);

router.get(
  '/:projectId/milestones',
  validate({ params: projectIdParamsSchema }),
  milestoneController.listProjectMilestones
);

router.post(
  '/:projectId/milestones',
  validate({ params: projectIdParamsSchema, body: createMilestoneSchema }),
  milestoneController.createMilestone
);

router.get(
  '/:projectId/tasks',
  validate({ params: projectTasksParamsSchema, query: listTasksQuerySchema }),
  taskController.listProjectTasks
);

router.post(
  '/:projectId/tasks',
  validate({ params: projectTasksParamsSchema, body: createTaskSchema }),
  taskController.createTask
);

export default router;

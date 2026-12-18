import { connectDB, disconnectDB } from '../src/config/db.js';
import { logger } from '../src/config/logger.js';
import { Activity } from '../src/models/Activity.js';
import { Announcement } from '../src/models/Announcement.js';
import { Attachment } from '../src/models/Attachment.js';
import { Comment } from '../src/models/Comment.js';
import { Milestone } from '../src/models/Milestone.js';
import { Notification } from '../src/models/Notification.js';
import { Project } from '../src/models/Project.js';
import { ResourceRequest } from '../src/models/ResourceRequest.js';
import { Task } from '../src/models/Task.js';
import { Team } from '../src/models/Team.js';
import { User } from '../src/models/User.js';
import { Workspace } from '../src/models/Workspace.js';
import { WorkspaceMember } from '../src/models/WorkspaceMember.js';

const MODELS = [
  User,
  Workspace,
  WorkspaceMember,
  Team,
  Project,
  Milestone,
  Task,
  Comment,
  Activity,
  Notification,
  Announcement,
  Attachment,
  ResourceRequest,
];

async function syncAllIndexes() {
  await connectDB();
  for (const Model of MODELS) {
    await Model.syncIndexes();
    logger.info(`Synced indexes for ${Model.modelName}`);
  }
  await disconnectDB();
}

syncAllIndexes().catch(async (err) => {
  logger.error('Index sync failed', { message: err.message, stack: err.stack });
  await disconnectDB();
  process.exit(1);
});

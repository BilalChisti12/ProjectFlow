import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { ACTIVITY_ACTIONS } from '../constants/enums.js';

const activitySchema = new mongoose.Schema(
  {
    workspaceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workspace',
      required: true,
      immutable: true,
    },
    projectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Project',
      default: null,
    },
    taskId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Task',
      default: null,
    },
    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    actorName: {
      type: String,
      required: true,
      trim: true,
    },
    action: {
      type: String,
      enum: ACTIVITY_ACTIONS,
      required: true,
    },
    summary: {
      type: String,
      required: true,
      trim: true,
      maxlength: 240,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  }
);

activitySchema.index({ workspaceId: 1, createdAt: -1 });
activitySchema.index({ workspaceId: 1, projectId: 1, createdAt: -1 });
activitySchema.index({ workspaceId: 1, taskId: 1, createdAt: -1 });
activitySchema.index({ workspaceId: 1, action: 1, createdAt: -1 });
if (env.ACTIVITY_RETENTION_DAYS > 0) {
  activitySchema.index(
    { createdAt: 1 },
    { expireAfterSeconds: env.ACTIVITY_RETENTION_DAYS * 86400 }
  );
}

export const Activity = mongoose.model('Activity', activitySchema);

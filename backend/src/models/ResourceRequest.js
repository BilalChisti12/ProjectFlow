import mongoose from 'mongoose';
import { RESOURCE_REQUEST_STATUSES, RESOURCE_REQUEST_TYPES } from '../constants/enums.js';

const resourceRequestSchema = new mongoose.Schema(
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
    teamId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Team',
      default: null,
    },
    taskId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Task',
      default: null,
    },
    requesterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    targetRole: {
      type: String,
      enum: ['ADMIN', 'PROJECT_MANAGER'],
      required: true,
    },
    type: {
      type: String,
      enum: RESOURCE_REQUEST_TYPES,
      default: 'ADDITIONAL_RESOURCE',
    },
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 140,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 1500,
    },
    status: {
      type: String,
      enum: RESOURCE_REQUEST_STATUSES,
      default: 'PENDING',
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    resolutionNote: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

resourceRequestSchema.index({ workspaceId: 1, status: 1, createdAt: -1 });

export const ResourceRequest = mongoose.model('ResourceRequest', resourceRequestSchema);

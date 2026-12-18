import mongoose from 'mongoose';
import {
  EXTENSION_STATUSES,
  REVIEW_STATUSES,
  TASK_PRIORITIES,
  TASK_STATUSES,
} from '../constants/enums.js';

const deadlineExtensionSchema = new mongoose.Schema(
  {
    requestedDueDate: { type: Date, default: null },
    reason: { type: String, trim: true, maxlength: 500, default: '' },
    status: { type: String, enum: EXTENSION_STATUSES, default: 'NONE' },
    requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    requestedAt: { type: Date, default: null },
    reviewedAt: { type: Date, default: null },
  },
  { _id: false }
);

const taskSchema = new mongoose.Schema(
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
      required: true,
      immutable: true,
    },
    teamId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Team',
      default: null,
    },
    parentTaskId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Task',
      default: null,
    },
    dependencies: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Task' }],
      default: [],
    },
    taskNumber: {
      type: Number,
      required: true,
      min: 1,
    },
    taskKey: {
      type: String,
      required: true,
      trim: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 160,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 5000,
      default: '',
    },
    status: {
      type: String,
      enum: TASK_STATUSES,
      default: 'TODO',
    },
    priority: {
      type: String,
      enum: TASK_PRIORITIES,
      default: 'MEDIUM',
    },
    progress: {
      type: Number,
      min: 0,
      max: 100,
      default: 0,
    },
    position: {
      type: Number,
      default: 1000,
    },
    assigneeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    reporterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    startDate: {
      type: Date,
      default: null,
    },
    dueDate: {
      type: Date,
      default: null,
    },
    completedAt: {
      type: Date,
      default: null,
    },
    reviewStatus: {
      type: String,
      enum: REVIEW_STATUSES,
      default: 'NONE',
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    reviewNotes: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    blockedReason: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },
    deadlineExtensionRequest: {
      type: deadlineExtensionSchema,
      default: () => ({}),
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

taskSchema.index({ projectId: 1, taskNumber: 1 }, { unique: true });
taskSchema.index({ projectId: 1, taskKey: 1 }, { unique: true });
taskSchema.index({ workspaceId: 1, projectId: 1, status: 1, position: 1 });
taskSchema.index({ workspaceId: 1, assigneeId: 1, status: 1 });
taskSchema.index({ workspaceId: 1, reporterId: 1, projectId: 1 });
taskSchema.index({ workspaceId: 1, teamId: 1, status: 1 });
taskSchema.index({ workspaceId: 1, parentTaskId: 1 });
taskSchema.index({ workspaceId: 1, status: 1, dueDate: 1 });
taskSchema.index({ workspaceId: 1, taskKey: 1 });
taskSchema.index({ workspaceId: 1, 'deadlineExtensionRequest.status': 1 });

export const Task = mongoose.model('Task', taskSchema);

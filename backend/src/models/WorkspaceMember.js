import mongoose from 'mongoose';
import { ROLES } from '../constants/enums.js';

const workspaceMemberSchema = new mongoose.Schema(
  {
    workspaceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workspace',
      required: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    role: {
      type: String,
      enum: ROLES,
      default: 'EMPLOYEE',
      required: true,
    },
    department: {
      type: String,
      trim: true,
      maxlength: 80,
      default: '',
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'DEACTIVATED', 'REMOVED'],
      default: 'ACTIVE',
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    removedAt: {
      type: Date,
      default: null,
    },
    joinedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    versionKey: false,
    collection: 'workspace_members',
  }
);

workspaceMemberSchema.index({ workspaceId: 1, userId: 1 }, { unique: true });
workspaceMemberSchema.index({ userId: 1, status: 1 });
workspaceMemberSchema.index({ workspaceId: 1, status: 1, role: 1, joinedAt: 1 });
workspaceMemberSchema.index({ workspaceId: 1, role: 1, isActive: 1 });

export const WorkspaceMember = mongoose.model('WorkspaceMember', workspaceMemberSchema);

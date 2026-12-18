import mongoose from 'mongoose';
import { TEAM_STATUSES } from '../constants/enums.js';

const teamSchema = new mongoose.Schema(
  {
    workspaceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workspace',
      required: true,
      immutable: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 80,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },
    department: {
      type: String,
      trim: true,
      maxlength: 80,
      default: '',
    },
    leadId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    memberIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
      default: [],
    },
    status: {
      type: String,
      enum: TEAM_STATUSES,
      default: 'ACTIVE',
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

teamSchema.index({ workspaceId: 1, name: 1 }, { unique: true });
teamSchema.index({ workspaceId: 1, leadId: 1 });
teamSchema.index({ workspaceId: 1, memberIds: 1 });

export const Team = mongoose.model('Team', teamSchema);

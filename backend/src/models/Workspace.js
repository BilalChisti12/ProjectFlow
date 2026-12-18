import mongoose from 'mongoose';
import { env } from '../config/env.js';

const workspaceSettingsSchema = new mongoose.Schema(
  {
    requireTeamLeadReview: { type: Boolean, default: true },
    departments: { type: [String], default: () => [...env.defaultDepartments] },
  },
  { _id: false }
);

const workspaceSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 80,
    },
    slug: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      match: /^[a-z0-9-]{2,60}$/,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },
    settings: {
      type: workspaceSettingsSchema,
      default: () => ({}),
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    removedMemberIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
      default: [],
      select: false,
    },
    orgSyncedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

workspaceSchema.index({ slug: 1 }, { unique: true });

export const Workspace = mongoose.model('Workspace', workspaceSchema);

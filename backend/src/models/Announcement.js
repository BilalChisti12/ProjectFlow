import mongoose from 'mongoose';
import { ANNOUNCEMENT_SCOPES } from '../constants/enums.js';

const announcementSchema = new mongoose.Schema(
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
    authorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    scope: {
      type: String,
      enum: ANNOUNCEMENT_SCOPES,
      default: 'WORKSPACE',
    },
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 120,
    },
    body: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 3000,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

announcementSchema.index({ workspaceId: 1, createdAt: -1 });
announcementSchema.index({ workspaceId: 1, projectId: 1, createdAt: -1 });

export const Announcement = mongoose.model('Announcement', announcementSchema);

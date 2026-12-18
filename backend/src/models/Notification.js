import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { NOTIFICATION_TYPES } from '../constants/enums.js';

const notificationSchema = new mongoose.Schema(
  {
    workspaceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workspace',
      required: true,
      immutable: true,
    },
    recipientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    type: {
      type: String,
      enum: NOTIFICATION_TYPES,
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 400,
    },
    entityType: {
      type: String,
      enum: ['PROJECT', 'TASK', 'TEAM', 'ANNOUNCEMENT', 'WORKSPACE', 'RESOURCE_REQUEST'],
      default: 'TASK',
    },
    entityId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    link: {
      type: String,
      trim: true,
      default: '',
    },
    dedupeKey: {
      type: String,
      trim: true,
      default: null,
    },
    isRead: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  }
);

notificationSchema.index({ workspaceId: 1, recipientId: 1, isRead: 1, createdAt: -1 });
notificationSchema.index(
  { workspaceId: 1, recipientId: 1, dedupeKey: 1 },
  {
    unique: true,
    partialFilterExpression: { dedupeKey: { $type: 'string' } },
  }
);
notificationSchema.index(
  { createdAt: 1 },
  { expireAfterSeconds: env.NOTIFICATION_RETENTION_DAYS * 86400 }
);

export const Notification = mongoose.model('Notification', notificationSchema);

import mongoose from 'mongoose';

const attachmentSchema = new mongoose.Schema(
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
    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    originalName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 255,
    },
    storedName: {
      type: String,
      required: true,
      trim: true,
    },
    storageDriver: {
      type: String,
      enum: ['local', 'gridfs', 's3'],
      default: 'local',
    },
    storageKey: {
      type: String,
      trim: true,
      default: '',
    },
    mimeType: {
      type: String,
      required: true,
      trim: true,
    },
    size: {
      type: Number,
      required: true,
      min: 1,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  }
);

attachmentSchema.index({ workspaceId: 1, projectId: 1, createdAt: -1 });
attachmentSchema.index({ workspaceId: 1, taskId: 1, createdAt: -1 });
attachmentSchema.index({ workspaceId: 1, storageDriver: 1 });

export const Attachment = mongoose.model('Attachment', attachmentSchema);

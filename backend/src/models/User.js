import mongoose from 'mongoose';

const notificationPreferencesSchema = new mongoose.Schema(
  {
    taskAssigned: { type: Boolean, default: true },
    taskReviewed: { type: Boolean, default: true },
    deadlineReminder: { type: Boolean, default: true },
    comments: { type: Boolean, default: true },
    announcements: { type: Boolean, default: true },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 80,
    },
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    jobTitle: {
      type: String,
      trim: true,
      maxlength: 80,
      default: '',
    },
    department: {
      type: String,
      trim: true,
      maxlength: 80,
      default: '',
    },
    avatarColor: {
      type: String,
      default: '#4F46E5',
      match: /^#[0-9A-Fa-f]{6}$/,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    mustChangePassword: {
      type: Boolean,
      default: false,
    },
    notificationPreferences: {
      type: notificationPreferencesSchema,
      default: () => ({}),
    },
    tokenVersion: {
      type: Number,
      default: 1,
      min: 1,
    },
    resetPasswordTokenHash: {
      type: String,
      select: false,
      default: null,
    },
    resetPasswordExpiresAt: {
      type: Date,
      select: false,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ resetPasswordTokenHash: 1 }, { sparse: true });

export const User = mongoose.model('User', userSchema);

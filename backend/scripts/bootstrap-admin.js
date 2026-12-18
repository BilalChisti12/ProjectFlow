import { z } from 'zod';
import { connectDB, disconnectDB, withOptionalTransaction } from '../src/config/db.js';
import { env } from '../config/env.js';
import { logger } from '../src/config/logger.js';
import { AVATAR_COLORS } from '../src/constants/enums.js';
import { User } from '../src/models/User.js';
import { Workspace } from '../src/models/Workspace.js';
import { WorkspaceMember } from '../src/models/WorkspaceMember.js';
import { hashPassword } from '../src/utils/password.js';

const schema = z.object({
  BOOTSTRAP_ADMIN_NAME: z.string().trim().min(2).max(80).default('Workspace Admin'),
  BOOTSTRAP_ADMIN_EMAIL: z.string().trim().email().toLowerCase(),
  BOOTSTRAP_ADMIN_PASSWORD: z
    .string()
    .min(8, 'BOOTSTRAP_ADMIN_PASSWORD must be at least 8 characters')
    .max(72)
    .regex(/[A-Za-z]/, 'Password must include a letter')
    .regex(/\d/, 'Password must include a number'),
  BOOTSTRAP_WORKSPACE_NAME: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .default(env.DEFAULT_WORKSPACE_NAME),
  BOOTSTRAP_WORKSPACE_SLUG: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]{2,60}$/)
    .default('primary-workspace'),
});

async function bootstrapAdmin() {
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    throw new Error(
      parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')
    );
  }

  await connectDB();

  const existingAdmin = await WorkspaceMember.exists({ role: 'ADMIN' });
  if (existingAdmin) {
    logger.warn('Bootstrap skipped: an ADMIN membership already exists');
    await disconnectDB();
    return;
  }

  const data = parsed.data;
  const passwordHash = await hashPassword(data.BOOTSTRAP_ADMIN_PASSWORD);

  await withOptionalTransaction(async (session) => {
    const opts = session ? { session } : {};
    const [user] = await User.create(
      [
        {
          name: data.BOOTSTRAP_ADMIN_NAME,
          email: data.BOOTSTRAP_ADMIN_EMAIL,
          passwordHash,
          avatarColor: AVATAR_COLORS[0],
          isActive: true,
          mustChangePassword: false,
        },
      ],
      opts
    );

    const [workspace] = await Workspace.create(
      [
        {
          name: data.BOOTSTRAP_WORKSPACE_NAME,
          slug: data.BOOTSTRAP_WORKSPACE_SLUG,
          createdBy: user._id,
          orgSyncedAt: new Date(),
        },
      ],
      opts
    );

    await WorkspaceMember.create(
      [
        {
          workspaceId: workspace._id,
          userId: user._id,
          role: 'ADMIN',
          status: 'ACTIVE',
          isActive: true,
        },
      ],
      opts
    );
  });

  logger.info('Production admin and workspace bootstrapped', {
    email: data.BOOTSTRAP_ADMIN_EMAIL,
    slug: data.BOOTSTRAP_WORKSPACE_SLUG,
  });

  await disconnectDB();
}

bootstrapAdmin().catch(async (err) => {
  logger.error('Bootstrap failed', { message: err.message });
  await disconnectDB();
  process.exit(1);
});

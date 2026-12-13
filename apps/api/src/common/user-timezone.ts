import { PrismaService } from '../prisma/prisma.service';
import { DEFAULT_TIMEZONE } from '@poshan/shared';

/** The user's IANA timezone from their profile, defaulting to Asia/Kolkata. */
export async function getUserTimezone(
  prisma: Pick<PrismaService, 'userProfile'>,
  userId: string,
): Promise<string> {
  const profile = await prisma.userProfile.findUnique({
    where: { userId },
    select: { timezone: true },
  });
  return profile?.timezone || DEFAULT_TIMEZONE;
}

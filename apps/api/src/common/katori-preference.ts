import { KatoriSizeSchema } from '@poshan/shared';
import { PrismaService } from '../prisma/prisma.service';

export async function getKatoriSize(
  prisma: Pick<PrismaService, 'userProfile'>,
  userId: string,
) {
  const profile = await prisma.userProfile.findUnique({
    where: { userId },
    select: { katoriSize: true },
  });
  return KatoriSizeSchema.parse(profile?.katoriSize ?? 'MEDIUM');
}

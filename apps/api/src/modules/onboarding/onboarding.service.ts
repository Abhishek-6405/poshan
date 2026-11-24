import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  DEFAULT_TIMEZONE,
  localDateOf,
  ageFromDateOfBirth,
  parseDateOfBirth,
  type OnboardingCompleteRequest,
  type OnboardingCompleteResponse,
} from '@poshan/shared';
import { toDbDate } from '../../common/local-date';
import { PrismaService } from '../../prisma/prisma.service';
import {
  toCompanionDto,
  toGoalDto,
  toMacroTargetDto,
  toProfileDto,
  toSettingsDto,
} from '../users/users.mappers';
import { UsersService } from '../users/users.service';

@Injectable()
export class OnboardingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly usersService: UsersService,
  ) {}

  /**
   * Saves every onboarding answer in one transaction:
   * consent first, then profile, first weight, goal + targets, and companion.
   */
  async complete(
    userId: string,
    input: OnboardingCompleteRequest,
  ): Promise<OnboardingCompleteResponse> {
    const existing = await this.prisma.user.findUnique({
      where: { id: userId },
    });
    if (!existing || existing.deletedAt) {
      throw new NotFoundException('User not found');
    }
    if (existing.onboardingCompletedAt) {
      throw new ConflictException(
        'Onboarding is already complete. You can edit details on your profile.',
      );
    }

    // Already validated by the zod schema.
    const dateOfBirth = parseDateOfBirth(input.dateOfBirth)!;
    if (
      ageFromDateOfBirth(input.dateOfBirth) < 18 &&
      !existing.ageGuardianConsentAt
    ) {
      throw new BadRequestException(
        'A parent or guardian must agree before an under-18 user can continue.',
      );
    }
    const now = new Date();

    const { response, timezone } = await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: { consentHealthAt: existing.consentHealthAt ?? now },
      });

      const profileData = {
        displayName: input.displayName,
        dateOfBirth,
        sex: input.sex,
        heightCm: input.heightCm,
        activityLevel: input.activityLevel,
        dietType: input.dietType,
        language: input.language,
      };
      const profile = await tx.userProfile.upsert({
        where: { userId },
        update: profileData,
        create: { ...profileData, userId },
      });
      const timezone = profile.timezone || DEFAULT_TIMEZONE;

      await tx.weightLog.create({
        data: {
          userId,
          weightKg: input.weightKg,
          loggedAt: now,
          localDate: toDbDate(localDateOf(now, timezone)),
        },
      });

      const { goal, macroTarget, targets } =
        await this.usersService.createGoalWithTarget(tx, {
          userId,
          type: input.goalType,
          dateOfBirth,
          sex: input.sex,
          heightCm: input.heightCm,
          activityLevel: input.activityLevel,
          weightKg: input.weightKg,
          doctorSupervised: existing.doctorSupervised,
          targetWeightKg: input.targetWeightKg,
          weeklyRatePct: input.weeklyRatePct,
          now,
          timezone,
        });

      const defaults = await tx.companionDefault.findUnique({
        where: { id: 'default' },
      });
      const companionData = {
        name: defaults?.name ?? 'Mango',
        buddyType: input.buddyType,
        buddyName: input.buddyName,
        stage: defaults?.stage ?? 1,
        xp: defaults?.xp ?? 0,
        mood: defaults?.mood ?? 'happy',
        outfitCode: defaults?.outfitCode ?? null,
        roomCode: defaults?.roomCode ?? null,
      };
      const companion = await tx.companionState.upsert({
        where: { userId },
        update: {},
        create: { ...companionData, userId },
      });

      const user = await tx.user.update({
        where: { id: userId },
        data: { gentleMode: input.gentleMode, onboardingCompletedAt: now },
      });

      return {
        timezone,
        response: {
          profile: toProfileDto(profile),
          settings: toSettingsDto(user, profile),
          goal: toGoalDto(goal),
          macroTarget: toMacroTargetDto(macroTarget),
          companion: toCompanionDto(companion),
          plan: this.usersService.toPlanSummary(targets),
        },
      };
    });
    await this.usersService.refreshGoalWeek(userId, now, timezone);
    return response;
  }
}

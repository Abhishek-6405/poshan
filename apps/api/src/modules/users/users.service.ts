import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma, Sex, GoalType, ActivityLevel } from '@prisma/client';
import {
  buildInitialTargets,
  ageFromDateOfBirth,
  checkGoalAllowed,
  DEFAULT_TIMEZONE,
  localDateOf,
  parseDateOfBirth,
  weekStartOf,
  type CreateGoalRequest,
  type CreateGoalResponse,
  type GoalsListResponse,
  type InitialTargets,
  type MeResponse,
  type UpdateProfileRequest,
  type UpdateProfileResponse,
  type UpdateSettingsRequest,
  type UpdateSettingsResponse,
  type UpdateBuddyRequest,
} from '@poshan/shared';
import { toDbDate } from '../../common/local-date';
import { PrismaService } from '../../prisma/prisma.service';
import { MetabolismService } from '../metabolism/metabolism.service';
import {
  toCompanionDto,
  toGoalDto,
  toMacroTargetDto,
  toProfileDto,
  toSettingsDto,
} from './users.mappers';

type Db = Prisma.TransactionClient | PrismaService;

export type GoalWithTargetInput = {
  userId: string;
  type: GoalType;
  dateOfBirth: Date;
  sex: Sex;
  heightCm: number;
  activityLevel: ActivityLevel;
  weightKg: number;
  doctorSupervised: boolean;
  targetWeightKg?: number;
  weeklyRatePct?: number;
  now: Date;
  timezone: string;
};

const HEALTH_FIELDS: ReadonlyArray<keyof UpdateProfileRequest> = [
  'dateOfBirth',
  'sex',
  'heightCm',
  'activityLevel',
  'dietType',
];

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  /** Extra /me fields; merged with the auth user payload by the auth controller. */
  async getMeDetails(userId: string): Promise<Omit<MeResponse, 'user'>> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        profile: true,
        companion: true,
        goals: {
          where: { isActive: true },
          orderBy: { startedAt: 'desc' },
          take: 1,
        },
        macroTargets: { orderBy: { weekStartDate: 'desc' }, take: 1 },
        weightLogs: {
          where: { deletedAt: null },
          orderBy: { loggedAt: 'desc' },
          take: 1,
        },
      },
    });
    if (!user || user.deletedAt) {
      throw new NotFoundException('User not found');
    }

    const activeGoal = user.goals[0];
    const currentTarget = user.macroTargets[0];
    return {
      profile: user.profile ? toProfileDto(user.profile) : null,
      settings: toSettingsDto(user, user.profile),
      onboardingCompleted: user.onboardingCompletedAt !== null,
      consentHealthAt: user.consentHealthAt?.toISOString() ?? null,
      activeGoal: activeGoal ? toGoalDto(activeGoal) : null,
      currentTarget: currentTarget ? toMacroTargetDto(currentTarget) : null,
      latestWeightKg: user.weightLogs[0]?.weightKg ?? null,
      companion: user.companion ? toCompanionDto(user.companion) : null,
    };
  }

  async updateProfile(
    userId: string,
    input: UpdateProfileRequest,
  ): Promise<UpdateProfileResponse> {
    const user = await this.findActiveUser(userId);

    const touchesHealthData = HEALTH_FIELDS.some(
      (key) => input[key] !== undefined,
    );
    if (touchesHealthData && !user.consentHealthAt) {
      throw new ForbiddenException(
        'Please give consent to store health data before adding health details.',
      );
    }

    if (input.dateOfBirth) {
      const activeFatLoss = await this.prisma.goal.findFirst({
        where: { userId, isActive: true, type: 'FAT_LOSS' },
      });
      const check = checkGoalAllowed('FAT_LOSS', input.dateOfBirth);
      if (activeFatLoss && !check.ok) {
        throw new BadRequestException(check.reason);
      }
    }

    const data = {
      displayName: input.displayName,
      dateOfBirth: input.dateOfBirth
        ? (parseDateOfBirth(input.dateOfBirth) ?? undefined)
        : undefined,
      sex: input.sex,
      heightCm: input.heightCm,
      activityLevel: input.activityLevel,
      dietType: input.dietType,
      katoriSize: input.katoriSize,
    };

    const profile = await this.prisma.userProfile.upsert({
      where: { userId },
      update: data,
      create: { ...data, userId },
    });
    return { profile: toProfileDto(profile) };
  }

  async updateSettings(
    userId: string,
    input: UpdateSettingsRequest,
  ): Promise<UpdateSettingsResponse> {
    await this.findActiveUser(userId);

    const [user, profile] = await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { gentleMode: input.gentleMode },
      }),
      this.prisma.userProfile.upsert({
        where: { userId },
        update: { language: input.language },
        create: { userId, language: input.language },
      }),
    ]);
    return { settings: toSettingsDto(user, profile) };
  }

  async listGoals(userId: string): Promise<GoalsListResponse> {
    const goals = await this.prisma.goal.findMany({
      where: { userId },
      orderBy: { startedAt: 'desc' },
    });
    return { goals: goals.map(toGoalDto) };
  }

  async updateBuddy(userId: string, input: UpdateBuddyRequest) {
    await this.findActiveUser(userId);
    const companion = await this.prisma.companionState.upsert({
      where: { userId },
      update: input,
      create: { userId, ...input },
    });
    return { companion: toCompanionDto(companion) };
  }

  async stats(userId: string) {
    const [days, badges] = await Promise.all([
      this.prisma.mealLog.findMany({
        // "Days logged" is a consistency stat; back-filled days don't count.
        where: {
          userId,
          deletedAt: null,
          isBackfilled: false,
          items: { some: {} },
        },
        distinct: ['localDate'],
        select: { localDate: true },
      }),
      this.prisma.userBadge.count({ where: { userId } }),
    ]);
    return { daysLogged: days.length, badges };
  }

  async exportData(userId: string) {
    await this.findActiveUser(userId);
    const data = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        phoneE164: true,
        createdAt: true,
        consentHealthAt: true,
        legalDocumentVersion: true,
        legalAcceptedAt: true,
        ageGuardianConsentAt: true,
        profile: true,
        goals: true,
        macroTargets: true,
        tdeeEstimates: true,
        mealLogs: { include: { items: true } },
        weightLogs: true,
        recipes: { include: { ingredients: true } },
        favorites: true,
        ownedFoods: { include: { nutrients: true, servingUnits: true } },
        companion: true,
        streaks: true,
        xpEvents: true,
        dayStatuses: true,
        waterLogs: true,
        moodCheckins: true,
        userBadges: true,
        userQuests: true,
        coinLedger: true,
        inventory: { include: { item: true } },
        adventures: { include: { postcard: true } },
        swapCards: { include: { card: true } },
        gameSessions: {
          select: {
            id: true,
            kind: true,
            localDate: true,
            answers: true,
            score: true,
            coins: true,
            completedAt: true,
            createdAt: true,
            updatedAt: true,
          },
        },
        aiDailyUsage: true,
        stepLogs: true,
        foodPrices: true,
        mealPlans: true,
        groceryLists: true,
      },
    });
    return data;
  }

  async deleteAccount(userId: string, confirmed: boolean) {
    if (!confirmed) throw new BadRequestException('Confirm account deletion');
    await this.findActiveUser(userId);
    await this.prisma.user.delete({ where: { id: userId } });
    return { ok: true };
  }

  async createGoal(
    userId: string,
    input: CreateGoalRequest,
  ): Promise<CreateGoalResponse> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        profile: true,
        weightLogs: {
          where: { deletedAt: null },
          orderBy: { loggedAt: 'desc' },
          take: 1,
        },
      },
    });
    if (!user || user.deletedAt) {
      throw new NotFoundException('User not found');
    }
    if (!user.consentHealthAt) {
      throw new ForbiddenException(
        'Please give consent to store health data first.',
      );
    }

    const profile = user.profile;
    const check = checkGoalAllowed(input.type, profile?.dateOfBirth ?? null);
    if (!check.ok) {
      throw new BadRequestException(check.reason);
    }

    const latestWeight = user.weightLogs[0]?.weightKg;
    if (
      !profile?.dateOfBirth ||
      !profile.sex ||
      !profile.heightCm ||
      !profile.activityLevel ||
      latestWeight === undefined
    ) {
      throw new BadRequestException(
        'Please finish your profile (sex, height, activity level and a weight entry) first.',
      );
    }

    const now = new Date();
    const timezone = profile.timezone || DEFAULT_TIMEZONE;
    const { goal, macroTarget, targets } = await this.prisma.$transaction(
      (tx) =>
        this.createGoalWithTarget(tx, {
          userId,
          type: input.type,
          dateOfBirth: profile.dateOfBirth!,
          sex: profile.sex!,
          heightCm: profile.heightCm!,
          activityLevel: profile.activityLevel!,
          weightKg: latestWeight,
          doctorSupervised: user.doctorSupervised,
          targetWeightKg: input.targetWeightKg,
          weeklyRatePct: input.weeklyRatePct,
          now,
          timezone,
        }),
    );
    await this.refreshGoalWeek(userId, now, timezone);

    return {
      goal: toGoalDto(goal),
      initialMacroTarget: toMacroTargetDto(macroTarget),
      plan: this.toPlanSummary(targets),
    };
  }

  /**
   * Ends any active goal, creates the new one, and writes this week's MacroTarget.
   * Shared by POST /me/goals and onboarding; callers run it inside a transaction.
   */
  async createGoalWithTarget(db: Db, input: GoalWithTargetInput) {
    const { now, timezone } = input;
    const targets = buildInitialTargets({
      weightKg: input.weightKg,
      heightCm: input.heightCm,
      ageYears: ageFromDateOfBirth(input.dateOfBirth, now),
      sex: input.sex,
      activityLevel: input.activityLevel,
      goal: input.type,
      doctorSupervised: input.doctorSupervised,
      weeklyRatePct: input.weeklyRatePct,
    });

    await db.goal.updateMany({
      where: { userId: input.userId, isActive: true },
      data: { isActive: false, endedAt: now },
    });

    const goal = await db.goal.create({
      data: {
        userId: input.userId,
        type: input.type,
        startWeightKg: input.weightKg,
        targetWeightKg: input.targetWeightKg ?? null,
        weeklyRatePct: targets.weeklyRatePct,
        isActive: true,
        startedAt: now,
      },
    });

    const weekStartDate = toDbDate(weekStartOf(localDateOf(now, timezone)));
    const targetData = {
      caloriesKcal: targets.caloriesKcal,
      proteinG: targets.proteinG,
      carbsG: targets.carbsG,
      fatG: targets.fatG,
      explanation: targets.explanation,
    };
    const macroTarget = await db.macroTarget.upsert({
      where: { userId_weekStartDate: { userId: input.userId, weekStartDate } },
      update: targetData,
      create: { ...targetData, userId: input.userId, weekStartDate },
    });

    return { goal, macroTarget, targets };
  }

  async refreshGoalWeek(
    userId: string,
    now: Date,
    timezone: string,
  ): Promise<void> {
    await new MetabolismService(this.prisma).refreshAfterGoalChange(
      userId,
      localDateOf(now, timezone),
    );
  }

  toPlanSummary(targets: InitialTargets) {
    return {
      bmrKcal: targets.bmrKcal,
      tdeeKcal: targets.tdeeKcal,
      weeklyRatePct: targets.weeklyRatePct,
      floorApplied: targets.floorApplied,
      explanation: targets.explanation,
    };
  }

  private async findActiveUser(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.deletedAt) {
      throw new NotFoundException('User not found');
    }
    return user;
  }
}

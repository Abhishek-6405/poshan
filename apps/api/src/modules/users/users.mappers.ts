import type {
  CompanionState,
  Goal as GoalRow,
  MacroTarget as MacroTargetRow,
  User,
  UserProfile,
} from '@prisma/client';
import type {
  Companion,
  Goal,
  MacroTarget,
  Profile,
  Settings,
} from '@poshan/shared';

/** Maps database rows to the JSON shapes defined in @poshan/shared. */

export function toProfileDto(profile: UserProfile): Profile {
  return {
    displayName: profile.displayName,
    dateOfBirth: profile.dateOfBirth
      ? profile.dateOfBirth.toISOString().slice(0, 10)
      : null,
    heightCm: profile.heightCm,
    sex: profile.sex,
    activityLevel: profile.activityLevel,
    dietType: profile.dietType,
    language: profile.language,
    timezone: profile.timezone,
    katoriSize: profile.katoriSize as Profile['katoriSize'],
  };
}

export function toSettingsDto(
  user: Pick<User, 'gentleMode' | 'doctorSupervised'>,
  profile: Pick<UserProfile, 'language'> | null,
): Settings {
  return {
    gentleMode: user.gentleMode,
    language: profile?.language ?? 'EN',
    doctorSupervised: user.doctorSupervised,
  };
}

export function toGoalDto(goal: GoalRow): Goal {
  return {
    id: goal.id,
    type: goal.type,
    startWeightKg: goal.startWeightKg,
    targetWeightKg: goal.targetWeightKg,
    weeklyRatePct: goal.weeklyRatePct,
    isActive: goal.isActive,
    startedAt: goal.startedAt.toISOString(),
    endedAt: goal.endedAt ? goal.endedAt.toISOString() : null,
  };
}

export function toMacroTargetDto(target: MacroTargetRow): MacroTarget {
  return {
    id: target.id,
    weekStartDate: target.weekStartDate.toISOString(),
    caloriesKcal: target.caloriesKcal,
    proteinG: target.proteinG,
    carbsG: target.carbsG,
    fatG: target.fatG,
    explanation: target.explanation,
  };
}

export function toCompanionDto(companion: CompanionState): Companion {
  return {
    name: companion.buddyName,
    buddyType: companion.buddyType as Companion['buddyType'],
    buddyName: companion.buddyName,
    stage: companion.stage,
    xp: companion.xp,
    mood: companion.mood,
  };
}

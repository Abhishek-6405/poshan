/**
 * Onboarding, profile, settings and goal schemas shared by web + API.
 */

import { z } from 'zod';
import {
  BuddySettingsSchema,
  BuddyTypeSchema,
  KatoriSizeSchema,
} from './buddy';
import { GoalTypeSchema, LanguageSchema, SexSchema } from './constants';
import {
  MAX_AGE_YEARS,
  WEIGHT_GAIN_RATE_PCT,
  WEIGHT_LOSS_RATE_PCT,
  ageFromDateOfBirth,
  checkGoalAllowed,
  parseDateOfBirth,
} from './safety';

export const ActivityLevelSchema = z.enum([
  'SEDENTARY',
  'LIGHT',
  'MODERATE',
  'ACTIVE',
  'VERY_ACTIVE',
]);
export type ActivityLevel = z.infer<typeof ActivityLevelSchema>;

export const DietTypeSchema = z.enum([
  'VEGETARIAN',
  'EGGETARIAN',
  'NON_VEGETARIAN',
  'JAIN',
  'VEGAN',
]);
export type DietType = z.infer<typeof DietTypeSchema>;

/** "YYYY-MM-DD", in the past, and a realistic age. */
export const DateOfBirthSchema = z
  .string()
  .trim()
  .refine(
    (value) => parseDateOfBirth(value) !== null,
    'Enter a valid date of birth',
  )
  .refine((value) => {
    const dob = parseDateOfBirth(value);
    return dob !== null && dob.getTime() < Date.now();
  }, 'Date of birth must be in the past')
  .refine((value) => {
    const dob = parseDateOfBirth(value);
    return dob !== null && ageFromDateOfBirth(dob) <= MAX_AGE_YEARS;
  }, 'Please check your date of birth');

export const HeightCmSchema = z
  .number({ invalid_type_error: 'Enter your height' })
  .min(100, 'Height looks too low (min 100 cm)')
  .max(250, 'Height looks too high (max 250 cm)');

export const WeightKgSchema = z
  .number({ invalid_type_error: 'Enter your weight' })
  .min(25, 'Weight looks too low (min 25 kg)')
  .max(350, 'Weight looks too high (max 350 kg)');

export const WeeklyRatePctSchema = z
  .number()
  .min(WEIGHT_GAIN_RATE_PCT.MIN)
  .max(
    WEIGHT_LOSS_RATE_PCT.MAX,
    `Weekly pace can be at most ${WEIGHT_LOSS_RATE_PCT.MAX}% of body weight`,
  );

export const DisplayNameSchema = z
  .string()
  .trim()
  .min(1, 'Tell us your name')
  .max(80);

// --- Onboarding ---

export const OnboardingCompleteRequestSchema = z
  .object({
    consentHealth: z.literal(true, {
      errorMap: () => ({
        message: 'Please agree to store your health data to continue',
      }),
    }),
    displayName: DisplayNameSchema,
    dateOfBirth: DateOfBirthSchema,
    sex: SexSchema,
    heightCm: HeightCmSchema,
    weightKg: WeightKgSchema,
    activityLevel: ActivityLevelSchema,
    dietType: DietTypeSchema,
    goalType: GoalTypeSchema,
    weeklyRatePct: WeeklyRatePctSchema.optional(),
    targetWeightKg: WeightKgSchema.optional(),
    language: LanguageSchema,
    gentleMode: z.boolean().default(false),
    buddyType: BuddyTypeSchema.default('MANGO'),
    buddyName: z.string().trim().min(1).max(40).default('Mango ji'),
  })
  .superRefine((value, ctx) => {
    const check = checkGoalAllowed(value.goalType, value.dateOfBirth);
    if (!check.ok) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['goalType'],
        message: check.reason,
      });
    }
  });
export type OnboardingCompleteRequest = z.infer<
  typeof OnboardingCompleteRequestSchema
>;

// --- Response shapes (dates are ISO strings; dateOfBirth is YYYY-MM-DD) ---

export const ProfileSchema = z.object({
  displayName: z.string().nullable(),
  dateOfBirth: z.string().nullable(),
  heightCm: z.number().nullable(),
  sex: SexSchema.nullable(),
  activityLevel: ActivityLevelSchema.nullable(),
  dietType: DietTypeSchema.nullable(),
  language: LanguageSchema,
  timezone: z.string(),
  katoriSize: KatoriSizeSchema.default('MEDIUM'),
});
export type Profile = z.infer<typeof ProfileSchema>;

export const SettingsSchema = z.object({
  gentleMode: z.boolean(),
  language: LanguageSchema,
  doctorSupervised: z.boolean(),
});
export type Settings = z.infer<typeof SettingsSchema>;

export const GoalSchema = z.object({
  id: z.string().uuid(),
  type: GoalTypeSchema,
  startWeightKg: z.number().nullable(),
  targetWeightKg: z.number().nullable(),
  weeklyRatePct: z.number().nullable(),
  isActive: z.boolean(),
  startedAt: z.string(),
  endedAt: z.string().nullable(),
});
export type Goal = z.infer<typeof GoalSchema>;

export const MacroTargetSchema = z.object({
  id: z.string().uuid(),
  weekStartDate: z.string(),
  caloriesKcal: z.number().int(),
  proteinG: z.number().int(),
  carbsG: z.number().int(),
  fatG: z.number().int(),
  explanation: z.string().nullable(),
});
export type MacroTarget = z.infer<typeof MacroTargetSchema>;

export const CompanionSchema = z.object({
  name: z.string(),
  buddyType: BuddyTypeSchema.default('MANGO'),
  buddyName: z.string().default('Mango ji'),
  stage: z.number().int(),
  xp: z.number().int(),
  mood: z.string(),
});
export type Companion = z.infer<typeof CompanionSchema>;

export const PlanSummarySchema = z.object({
  bmrKcal: z.number(),
  tdeeKcal: z.number(),
  weeklyRatePct: z.number(),
  floorApplied: z.boolean(),
  explanation: z.string(),
});
export type PlanSummary = z.infer<typeof PlanSummarySchema>;

export const OnboardingCompleteResponseSchema = z.object({
  profile: ProfileSchema,
  settings: SettingsSchema,
  goal: GoalSchema,
  macroTarget: MacroTargetSchema,
  companion: CompanionSchema,
  plan: PlanSummarySchema,
});
export type OnboardingCompleteResponse = z.infer<
  typeof OnboardingCompleteResponseSchema
>;

// --- Profile & settings ---

export const UpdateProfileRequestSchema = z
  .object({
    displayName: DisplayNameSchema,
    dateOfBirth: DateOfBirthSchema,
    sex: SexSchema,
    heightCm: HeightCmSchema,
    activityLevel: ActivityLevelSchema,
    dietType: DietTypeSchema,
    katoriSize: KatoriSizeSchema,
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, 'Nothing to update');
export type UpdateProfileRequest = z.infer<typeof UpdateProfileRequestSchema>;

export const UpdateProfileResponseSchema = z.object({ profile: ProfileSchema });
export type UpdateProfileResponse = z.infer<typeof UpdateProfileResponseSchema>;

export const UpdateSettingsRequestSchema = z
  .object({
    gentleMode: z.boolean(),
    language: LanguageSchema,
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, 'Nothing to update');
export type UpdateSettingsRequest = z.infer<typeof UpdateSettingsRequestSchema>;

export const UpdateSettingsResponseSchema = z.object({
  settings: SettingsSchema,
});
export type UpdateSettingsResponse = z.infer<
  typeof UpdateSettingsResponseSchema
>;
export const UpdateBuddyRequestSchema = BuddySettingsSchema;
export type UpdateBuddyRequest = z.infer<typeof UpdateBuddyRequestSchema>;
export const UpdateBuddyResponseSchema = z.object({
  companion: CompanionSchema,
});

// --- Goals ---

export const CreateGoalRequestSchema = z.object({
  type: GoalTypeSchema,
  targetWeightKg: WeightKgSchema.optional(),
  weeklyRatePct: WeeklyRatePctSchema.optional(),
});
export type CreateGoalRequest = z.infer<typeof CreateGoalRequestSchema>;

export const CreateGoalResponseSchema = z.object({
  goal: GoalSchema,
  initialMacroTarget: MacroTargetSchema,
  plan: PlanSummarySchema,
});
export type CreateGoalResponse = z.infer<typeof CreateGoalResponseSchema>;

export const GoalsListResponseSchema = z.object({ goals: z.array(GoalSchema) });
export type GoalsListResponse = z.infer<typeof GoalsListResponseSchema>;

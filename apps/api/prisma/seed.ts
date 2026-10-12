/**
 * Poshan database seed.
 *
 * Nutrition values below are PLACEHOLDERS for development only.
 * They are approximate / typical values and must be verified against
 * IFCT 2017 (or another authoritative source) before production use.
 * Every seeded food is stored with isVerified = false.
 */

import { config as loadEnv } from 'dotenv';
import { PrismaClient, FoodSource } from '@prisma/client';
import { findRepoRootEnvPath } from '../src/common/repo-root-env';
import { seedWorld } from './seed-world';
import { seedPlanning } from './seed-planning';
import {
  INDIAN_PLACEHOLDER_FOOD_COUNT,
  PLACEHOLDER_NUTRITION_NOTE,
  seedIndianPlaceholderFoods,
} from './seed-indian-foods';

loadEnv({ path: findRepoRootEnvPath(__dirname) });

const prisma = new PrismaClient();

type NutrientInput = {
  energyKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG?: number;
  sugarG?: number;
  sodiumMg?: number;
};

type ServingInput = {
  name: string;
  gramsPerUnit: number;
  isDefault?: boolean;
};

type DietTags = {
  isVegetarian: boolean;
  isVegan: boolean;
  isJain: boolean;
  containsEgg: boolean;
  containsMeat: boolean;
};

/**
 * Diet presets follow the most common home recipe and stay conservative:
 * a dish is Jain only without root vegetables, onion, garlic or ginger,
 * and vegan only when it is usually cooked without dairy or ghee.
 */
const VEGAN_JAIN: DietTags = {
  isVegetarian: true,
  isVegan: true,
  isJain: true,
  containsEgg: false,
  containsMeat: false,
};
const VEGAN: DietTags = {
  isVegetarian: true,
  isVegan: true,
  isJain: false,
  containsEgg: false,
  containsMeat: false,
};
const LACTO_JAIN: DietTags = {
  isVegetarian: true,
  isVegan: false,
  isJain: true,
  containsEgg: false,
  containsMeat: false,
};
const LACTO: DietTags = {
  isVegetarian: true,
  isVegan: false,
  isJain: false,
  containsEgg: false,
  containsMeat: false,
};
const EGG: DietTags = {
  isVegetarian: false,
  isVegan: false,
  isJain: false,
  containsEgg: true,
  containsMeat: false,
};
const MEAT: DietTags = {
  isVegetarian: false,
  isVegan: false,
  isJain: false,
  containsEgg: false,
  containsMeat: true,
};

type FoodSeed = {
  /** Stable id for upserts: used as sourceRef with source IFCT */
  slug: string;
  nameEn: string;
  nameHi?: string;
  nameMr?: string;
  aliases?: string[];
  diet: DietTags;
  nutrients: NutrientInput;
  servings: ServingInput[];
};

const FOODS: FoodSeed[] = [
  {
    slug: 'roti',
    diet: VEGAN_JAIN,
    nameEn: 'Roti',
    nameHi: 'रोटी',
    nameMr: 'पोळी',
    aliases: ['chapati', 'phulka', 'roti', 'whole wheat roti'],
    nutrients: {
      energyKcal: 297,
      proteinG: 9.5,
      carbsG: 51,
      fatG: 5.5,
      fiberG: 5.2,
    },
    servings: [
      { name: 'piece', gramsPerUnit: 40, isDefault: true },
      { name: 'g', gramsPerUnit: 1 },
    ],
  },
  {
    slug: 'paratha',
    diet: LACTO,
    nameEn: 'Paratha',
    nameHi: 'पराठा',
    nameMr: 'पराठा',
    aliases: ['paratha', 'parantha', 'aloo paratha'],
    nutrients: {
      energyKcal: 320,
      proteinG: 7.5,
      carbsG: 42,
      fatG: 13,
      fiberG: 4,
    },
    servings: [
      { name: 'piece', gramsPerUnit: 80, isDefault: true },
      { name: 'g', gramsPerUnit: 1 },
    ],
  },
  {
    slug: 'steamed-rice',
    diet: VEGAN_JAIN,
    nameEn: 'Steamed rice',
    nameHi: 'चावल',
    nameMr: 'भात',
    aliases: ['rice', 'chawal', 'bhaat', 'plain rice'],
    nutrients: {
      energyKcal: 130,
      proteinG: 2.7,
      carbsG: 28,
      fatG: 0.3,
      fiberG: 0.4,
    },
    servings: [
      { name: 'katori', gramsPerUnit: 150, isDefault: true },
      { name: 'plate', gramsPerUnit: 300 },
      { name: 'g', gramsPerUnit: 1 },
    ],
  },
  {
    slug: 'jeera-rice',
    diet: LACTO_JAIN,
    nameEn: 'Jeera rice',
    nameHi: 'जीरा राइस',
    nameMr: 'जिरे भात',
    aliases: ['cumin rice', 'jeera rice'],
    nutrients: {
      energyKcal: 145,
      proteinG: 2.8,
      carbsG: 27,
      fatG: 3.2,
      fiberG: 0.5,
    },
    servings: [
      { name: 'katori', gramsPerUnit: 150, isDefault: true },
      { name: 'plate', gramsPerUnit: 300 },
      { name: 'g', gramsPerUnit: 1 },
    ],
  },
  {
    slug: 'dal-tadka',
    diet: LACTO,
    nameEn: 'Dal tadka',
    nameHi: 'दाल तड़का',
    nameMr: 'डाळ तडका',
    aliases: ['dal', 'toor dal', 'arhar dal', 'yellow dal'],
    nutrients: {
      energyKcal: 110,
      proteinG: 6.5,
      carbsG: 14,
      fatG: 3.2,
      fiberG: 3.5,
    },
    servings: [
      { name: 'katori', gramsPerUnit: 150, isDefault: true },
      { name: 'spoon', gramsPerUnit: 15 },
      { name: 'g', gramsPerUnit: 1 },
    ],
  },
  {
    slug: 'moong-dal',
    diet: LACTO,
    nameEn: 'Moong dal',
    nameHi: 'मूंग दाल',
    nameMr: 'मुग डाळ',
    aliases: ['moong dal', 'mung dal', 'yellow moong'],
    nutrients: {
      energyKcal: 105,
      proteinG: 7.2,
      carbsG: 15,
      fatG: 1.8,
      fiberG: 3.8,
    },
    servings: [
      { name: 'katori', gramsPerUnit: 150, isDefault: true },
      { name: 'spoon', gramsPerUnit: 15 },
      { name: 'g', gramsPerUnit: 1 },
    ],
  },
  {
    slug: 'masoor-dal',
    diet: VEGAN,
    nameEn: 'Masoor dal',
    nameHi: 'मसूर दाल',
    nameMr: 'मसूर डाळ',
    aliases: ['masoor', 'red lentil dal'],
    nutrients: {
      energyKcal: 116,
      proteinG: 7.8,
      carbsG: 16,
      fatG: 2.0,
      fiberG: 4.0,
    },
    servings: [
      { name: 'katori', gramsPerUnit: 150, isDefault: true },
      { name: 'spoon', gramsPerUnit: 15 },
      { name: 'g', gramsPerUnit: 1 },
    ],
  },
  {
    slug: 'rajma',
    diet: VEGAN,
    nameEn: 'Rajma',
    nameHi: 'राजमा',
    nameMr: 'राजमा',
    aliases: ['kidney beans', 'rajma curry', 'rajmah'],
    nutrients: {
      energyKcal: 140,
      proteinG: 8.5,
      carbsG: 18,
      fatG: 3.5,
      fiberG: 5.5,
    },
    servings: [
      { name: 'katori', gramsPerUnit: 160, isDefault: true },
      { name: 'spoon', gramsPerUnit: 15 },
      { name: 'g', gramsPerUnit: 1 },
    ],
  },
  {
    slug: 'chole',
    diet: VEGAN,
    nameEn: 'Chole',
    nameHi: 'छोले',
    nameMr: 'छोले',
    aliases: ['chana masala', 'chickpea curry', 'chole masala'],
    nutrients: {
      energyKcal: 160,
      proteinG: 8.0,
      carbsG: 20,
      fatG: 5.5,
      fiberG: 6.0,
    },
    servings: [
      { name: 'katori', gramsPerUnit: 160, isDefault: true },
      { name: 'spoon', gramsPerUnit: 15 },
      { name: 'g', gramsPerUnit: 1 },
    ],
  },
  {
    slug: 'paneer',
    diet: LACTO_JAIN,
    nameEn: 'Paneer',
    nameHi: 'पनीर',
    nameMr: 'पनीर',
    aliases: ['cottage cheese', 'indian cottage cheese', 'paneer cubes'],
    nutrients: {
      energyKcal: 265,
      proteinG: 18.3,
      carbsG: 1.2,
      fatG: 20.8,
      fiberG: 0,
    },
    servings: [
      { name: 'piece', gramsPerUnit: 50, isDefault: true },
      { name: 'katori', gramsPerUnit: 100 },
      { name: 'g', gramsPerUnit: 1 },
    ],
  },
  {
    slug: 'palak-paneer',
    diet: LACTO,
    nameEn: 'Palak paneer',
    nameHi: 'पालक पनीर',
    nameMr: 'पालक पनीर',
    aliases: ['spinach paneer', 'palak paneer'],
    nutrients: {
      energyKcal: 180,
      proteinG: 10,
      carbsG: 6,
      fatG: 13,
      fiberG: 2.5,
    },
    servings: [
      { name: 'katori', gramsPerUnit: 150, isDefault: true },
      { name: 'spoon', gramsPerUnit: 15 },
      { name: 'g', gramsPerUnit: 1 },
    ],
  },
  {
    slug: 'curd',
    diet: LACTO_JAIN,
    nameEn: 'Curd',
    nameHi: 'दही',
    nameMr: 'दही',
    aliases: ['dahi', 'yogurt', 'plain curd'],
    nutrients: {
      energyKcal: 60,
      proteinG: 3.5,
      carbsG: 4.5,
      fatG: 3.0,
      sugarG: 4.0,
    },
    servings: [
      { name: 'katori', gramsPerUnit: 150, isDefault: true },
      { name: 'spoon', gramsPerUnit: 15 },
      { name: 'g', gramsPerUnit: 1 },
    ],
  },
  {
    slug: 'milk-toned',
    diet: LACTO_JAIN,
    nameEn: 'Milk (toned)',
    nameHi: 'दूध',
    nameMr: 'दूध',
    aliases: ['milk', 'doodh', 'toned milk'],
    nutrients: {
      energyKcal: 58,
      proteinG: 3.2,
      carbsG: 4.8,
      fatG: 3.0,
      sugarG: 4.8,
    },
    servings: [
      { name: 'glass', gramsPerUnit: 200, isDefault: true },
      { name: 'ml', gramsPerUnit: 1 },
    ],
  },
  {
    slug: 'chai',
    diet: LACTO,
    nameEn: 'Chai',
    nameHi: 'चाय',
    nameMr: 'चहा',
    aliases: ['tea', 'masala chai', 'milk tea', 'chaha'],
    nutrients: {
      energyKcal: 45,
      proteinG: 1.5,
      carbsG: 6.5,
      fatG: 1.5,
      sugarG: 5.5,
    },
    servings: [
      { name: 'glass', gramsPerUnit: 150, isDefault: true },
      { name: 'cup', gramsPerUnit: 120 },
      { name: 'ml', gramsPerUnit: 1 },
    ],
  },
  {
    slug: 'poha',
    diet: VEGAN,
    nameEn: 'Poha',
    nameHi: 'पोहा',
    nameMr: 'पोहे',
    aliases: ['poha', 'pohe', 'flattened rice'],
    nutrients: {
      energyKcal: 170,
      proteinG: 3.5,
      carbsG: 30,
      fatG: 4.5,
      fiberG: 1.5,
    },
    servings: [
      { name: 'plate', gramsPerUnit: 200, isDefault: true },
      { name: 'katori', gramsPerUnit: 120 },
      { name: 'g', gramsPerUnit: 1 },
    ],
  },
  {
    slug: 'upma',
    diet: VEGAN,
    nameEn: 'Upma',
    nameHi: 'उपमा',
    nameMr: 'उपमा',
    aliases: ['upma', 'rava upma', 'sooji upma'],
    nutrients: {
      energyKcal: 155,
      proteinG: 3.8,
      carbsG: 24,
      fatG: 5.0,
      fiberG: 2.0,
    },
    servings: [
      { name: 'plate', gramsPerUnit: 200, isDefault: true },
      { name: 'katori', gramsPerUnit: 130 },
      { name: 'g', gramsPerUnit: 1 },
    ],
  },
  {
    slug: 'idli',
    diet: VEGAN,
    nameEn: 'Idli',
    nameHi: 'इडली',
    nameMr: 'इडली',
    aliases: ['idli', 'rice idli'],
    nutrients: {
      energyKcal: 120,
      proteinG: 3.5,
      carbsG: 24,
      fatG: 0.5,
      fiberG: 1.2,
    },
    servings: [
      { name: 'piece', gramsPerUnit: 40, isDefault: true },
      { name: 'g', gramsPerUnit: 1 },
    ],
  },
  {
    slug: 'dosa',
    diet: VEGAN,
    nameEn: 'Dosa',
    nameHi: 'डोसा',
    nameMr: 'डोसा',
    aliases: ['dosa', 'plain dosa', 'dose'],
    nutrients: {
      energyKcal: 180,
      proteinG: 4.0,
      carbsG: 30,
      fatG: 5.0,
      fiberG: 1.5,
    },
    servings: [
      { name: 'piece', gramsPerUnit: 100, isDefault: true },
      { name: 'g', gramsPerUnit: 1 },
    ],
  },
  {
    slug: 'sambar',
    diet: VEGAN,
    nameEn: 'Sambar',
    nameHi: 'सांबर',
    nameMr: 'सांबार',
    aliases: ['sambar', 'sambhar'],
    nutrients: {
      energyKcal: 70,
      proteinG: 3.5,
      carbsG: 10,
      fatG: 1.8,
      fiberG: 2.5,
    },
    servings: [
      { name: 'katori', gramsPerUnit: 150, isDefault: true },
      { name: 'spoon', gramsPerUnit: 15 },
      { name: 'g', gramsPerUnit: 1 },
    ],
  },
  {
    slug: 'coconut-chutney',
    diet: VEGAN,
    nameEn: 'Coconut chutney',
    nameHi: 'नारियल चटनी',
    nameMr: 'नारळ चटणी',
    aliases: ['chutney', 'nariyal chutney', 'coconut chutney'],
    nutrients: {
      energyKcal: 180,
      proteinG: 2.5,
      carbsG: 8,
      fatG: 15,
      fiberG: 3.0,
    },
    servings: [
      { name: 'spoon', gramsPerUnit: 20, isDefault: true },
      { name: 'g', gramsPerUnit: 1 },
    ],
  },
  {
    slug: 'aloo-sabzi',
    diet: VEGAN,
    nameEn: 'Aloo sabzi',
    nameHi: 'आलू सब्जी',
    nameMr: 'बटाटा भाजी',
    aliases: ['potato curry', 'aloo ki sabzi', 'batata bhaji'],
    nutrients: {
      energyKcal: 120,
      proteinG: 2.0,
      carbsG: 16,
      fatG: 5.5,
      fiberG: 2.0,
    },
    servings: [
      { name: 'katori', gramsPerUnit: 140, isDefault: true },
      { name: 'spoon', gramsPerUnit: 15 },
      { name: 'g', gramsPerUnit: 1 },
    ],
  },
  {
    slug: 'bhindi-sabzi',
    diet: VEGAN,
    nameEn: 'Bhindi sabzi',
    nameHi: 'भिंडी सब्जी',
    nameMr: 'भेंडी भाजी',
    aliases: ['okra', 'lady finger', 'bhindi fry'],
    nutrients: {
      energyKcal: 95,
      proteinG: 2.2,
      carbsG: 8,
      fatG: 6.0,
      fiberG: 3.0,
    },
    servings: [
      { name: 'katori', gramsPerUnit: 120, isDefault: true },
      { name: 'spoon', gramsPerUnit: 15 },
      { name: 'g', gramsPerUnit: 1 },
    ],
  },
  {
    slug: 'khichdi',
    diet: LACTO,
    nameEn: 'Khichdi',
    nameHi: 'खिचड़ी',
    nameMr: 'खिचडी',
    aliases: ['khichdi', 'khichadi', 'moong khichdi'],
    nutrients: {
      energyKcal: 125,
      proteinG: 4.5,
      carbsG: 20,
      fatG: 3.0,
      fiberG: 2.2,
    },
    servings: [
      { name: 'plate', gramsPerUnit: 250, isDefault: true },
      { name: 'katori', gramsPerUnit: 150 },
      { name: 'g', gramsPerUnit: 1 },
    ],
  },
  {
    slug: 'thepla',
    diet: LACTO,
    nameEn: 'Thepla',
    nameHi: 'थेपला',
    nameMr: 'थेपला',
    aliases: ['thepla', 'methi thepla'],
    nutrients: {
      energyKcal: 310,
      proteinG: 8.0,
      carbsG: 40,
      fatG: 12,
      fiberG: 5.0,
    },
    servings: [
      { name: 'piece', gramsPerUnit: 45, isDefault: true },
      { name: 'g', gramsPerUnit: 1 },
    ],
  },
  {
    slug: 'dhokla',
    diet: LACTO,
    nameEn: 'Dhokla',
    nameHi: 'ढोकला',
    nameMr: 'ढोकळा',
    aliases: ['khaman', 'khaman dhokla', 'dhokla'],
    nutrients: {
      energyKcal: 160,
      proteinG: 6.0,
      carbsG: 24,
      fatG: 4.5,
      fiberG: 2.5,
    },
    servings: [
      { name: 'piece', gramsPerUnit: 50, isDefault: true },
      { name: 'g', gramsPerUnit: 1 },
    ],
  },
  {
    slug: 'besan-cheela',
    diet: VEGAN,
    nameEn: 'Besan cheela',
    nameHi: 'बेसन चीला',
    nameMr: 'बेसन चिला',
    aliases: ['chilla', 'besan pancake', 'pudla'],
    nutrients: {
      energyKcal: 200,
      proteinG: 9.0,
      carbsG: 22,
      fatG: 8.0,
      fiberG: 4.0,
    },
    servings: [
      { name: 'piece', gramsPerUnit: 80, isDefault: true },
      { name: 'g', gramsPerUnit: 1 },
    ],
  },
  {
    slug: 'lassi',
    diet: LACTO_JAIN,
    nameEn: 'Lassi',
    nameHi: 'लस्सी',
    nameMr: 'लस्सी',
    aliases: ['sweet lassi', 'lassi'],
    nutrients: {
      energyKcal: 75,
      proteinG: 2.8,
      carbsG: 12,
      fatG: 2.0,
      sugarG: 11,
    },
    servings: [
      { name: 'glass', gramsPerUnit: 250, isDefault: true },
      { name: 'ml', gramsPerUnit: 1 },
    ],
  },
  {
    slug: 'chaas',
    diet: LACTO_JAIN,
    nameEn: 'Chaas',
    nameHi: 'छाछ',
    nameMr: 'ताक',
    aliases: ['buttermilk', 'chaach', 'tak'],
    nutrients: {
      energyKcal: 30,
      proteinG: 1.5,
      carbsG: 3.0,
      fatG: 1.0,
      sugarG: 2.5,
    },
    servings: [
      { name: 'glass', gramsPerUnit: 200, isDefault: true },
      { name: 'ml', gramsPerUnit: 1 },
    ],
  },
  {
    slug: 'boiled-egg',
    diet: EGG,
    nameEn: 'Boiled egg',
    nameHi: 'उबला अंडा',
    nameMr: 'उकडलेले अंडे',
    aliases: ['egg', 'anda', 'hard boiled egg'],
    nutrients: { energyKcal: 155, proteinG: 12.6, carbsG: 1.1, fatG: 10.6 },
    servings: [
      { name: 'piece', gramsPerUnit: 50, isDefault: true },
      { name: 'g', gramsPerUnit: 1 },
    ],
  },
  {
    slug: 'omelette',
    diet: EGG,
    nameEn: 'Omelette',
    nameHi: 'ऑमलेट',
    nameMr: 'ऑमलेट',
    aliases: ['omelet', 'egg omelette', 'anda omelette'],
    nutrients: { energyKcal: 180, proteinG: 12, carbsG: 1.5, fatG: 14 },
    servings: [
      { name: 'piece', gramsPerUnit: 80, isDefault: true },
      { name: 'g', gramsPerUnit: 1 },
    ],
  },
  {
    slug: 'chicken-curry',
    diet: MEAT,
    nameEn: 'Chicken curry',
    nameHi: 'चिकन करी',
    nameMr: 'चिकन रस्सा',
    aliases: ['murgh curry', 'chicken gravy'],
    nutrients: {
      energyKcal: 165,
      proteinG: 18,
      carbsG: 4,
      fatG: 9,
      fiberG: 0.5,
    },
    servings: [
      { name: 'katori', gramsPerUnit: 150, isDefault: true },
      { name: 'piece', gramsPerUnit: 60 },
      { name: 'spoon', gramsPerUnit: 15 },
      { name: 'g', gramsPerUnit: 1 },
    ],
  },
  {
    slug: 'veg-biryani',
    diet: LACTO,
    nameEn: 'Veg biryani',
    nameHi: 'वेज बिरयानी',
    nameMr: 'वेज बिर्याणी',
    aliases: ['biryani', 'vegetable biryani'],
    nutrients: {
      energyKcal: 170,
      proteinG: 4.0,
      carbsG: 26,
      fatG: 5.5,
      fiberG: 2.0,
    },
    servings: [
      { name: 'plate', gramsPerUnit: 300, isDefault: true },
      { name: 'katori', gramsPerUnit: 180 },
      { name: 'g', gramsPerUnit: 1 },
    ],
  },
  {
    slug: 'samosa',
    diet: VEGAN,
    nameEn: 'Samosa',
    nameHi: 'समोसा',
    nameMr: 'समोसा',
    aliases: ['samosa', 'aloo samosa'],
    nutrients: {
      energyKcal: 280,
      proteinG: 5.0,
      carbsG: 32,
      fatG: 15,
      fiberG: 2.5,
    },
    servings: [
      { name: 'piece', gramsPerUnit: 70, isDefault: true },
      { name: 'g', gramsPerUnit: 1 },
    ],
  },
  {
    slug: 'pav-bhaji',
    diet: LACTO,
    nameEn: 'Pav bhaji',
    nameHi: 'पाव भाजी',
    nameMr: 'पाव भाजी',
    aliases: ['pav bhaji', 'bhaji pav'],
    nutrients: {
      energyKcal: 160,
      proteinG: 4.0,
      carbsG: 22,
      fatG: 6.5,
      fiberG: 3.0,
    },
    servings: [
      { name: 'plate', gramsPerUnit: 280, isDefault: true },
      { name: 'g', gramsPerUnit: 1 },
    ],
  },
  {
    slug: 'misal-pav',
    diet: VEGAN,
    nameEn: 'Misal pav',
    nameHi: 'मिसळ पाव',
    nameMr: 'मिसळ पाव',
    aliases: ['misal pav curry'],
    nutrients: {
      energyKcal: 175,
      proteinG: 7.0,
      carbsG: 22,
      fatG: 7.0,
      fiberG: 4.5,
    },
    servings: [
      { name: 'plate', gramsPerUnit: 300, isDefault: true },
      { name: 'g', gramsPerUnit: 1 },
    ],
  },
  {
    slug: 'bhakri',
    diet: VEGAN_JAIN,
    nameEn: 'Bhakri',
    nameHi: 'भाकरी',
    nameMr: 'भाकरी',
    aliases: ['jowar bhakri', 'bajra bhakri', 'bhakri'],
    nutrients: {
      energyKcal: 250,
      proteinG: 7.5,
      carbsG: 48,
      fatG: 3.5,
      fiberG: 6.0,
    },
    servings: [
      { name: 'piece', gramsPerUnit: 60, isDefault: true },
      { name: 'g', gramsPerUnit: 1 },
    ],
  },
  {
    slug: 'ragi-roti',
    diet: VEGAN_JAIN,
    nameEn: 'Ragi roti',
    nameHi: 'रागी रोटी',
    nameMr: 'नाचणी भाकरी',
    aliases: ['nachni roti', 'finger millet roti', 'ragi'],
    nutrients: {
      energyKcal: 280,
      proteinG: 8.0,
      carbsG: 52,
      fatG: 4.0,
      fiberG: 7.5,
    },
    servings: [
      { name: 'piece', gramsPerUnit: 50, isDefault: true },
      { name: 'g', gramsPerUnit: 1 },
    ],
  },
  {
    slug: 'sprouts-salad',
    diet: VEGAN,
    nameEn: 'Sprouts salad',
    nameHi: 'स्प्राउट्स',
    nameMr: 'मोड आलेली डाळ',
    aliases: ['moong sprouts', 'sprouted moong', 'sprouts'],
    nutrients: {
      energyKcal: 90,
      proteinG: 7.5,
      carbsG: 12,
      fatG: 0.8,
      fiberG: 4.0,
    },
    servings: [
      { name: 'katori', gramsPerUnit: 100, isDefault: true },
      { name: 'handful', gramsPerUnit: 40 },
      { name: 'g', gramsPerUnit: 1 },
    ],
  },
  {
    slug: 'cucumber-tomato-salad',
    diet: VEGAN,
    nameEn: 'Cucumber tomato salad',
    nameHi: 'ककड़ी टमाटर सलाद',
    nameMr: 'काकडी टोमॅटो कोशिंबीर',
    aliases: ['salad', 'kachumber', 'koshimbir'],
    nutrients: {
      energyKcal: 25,
      proteinG: 1.0,
      carbsG: 4.5,
      fatG: 0.2,
      fiberG: 1.5,
    },
    servings: [
      { name: 'katori', gramsPerUnit: 100, isDefault: true },
      { name: 'g', gramsPerUnit: 1 },
    ],
  },
  {
    slug: 'banana',
    diet: VEGAN_JAIN,
    nameEn: 'Banana',
    nameHi: 'केला',
    nameMr: 'केळे',
    aliases: ['kela', 'banana'],
    nutrients: {
      energyKcal: 89,
      proteinG: 1.1,
      carbsG: 23,
      fatG: 0.3,
      fiberG: 2.6,
      sugarG: 12,
    },
    servings: [
      { name: 'piece', gramsPerUnit: 100, isDefault: true },
      { name: 'g', gramsPerUnit: 1 },
    ],
  },
  {
    slug: 'apple',
    diet: VEGAN_JAIN,
    nameEn: 'Apple',
    nameHi: 'सेब',
    nameMr: 'सफरचंद',
    aliases: ['seb', 'apple'],
    nutrients: {
      energyKcal: 52,
      proteinG: 0.3,
      carbsG: 14,
      fatG: 0.2,
      fiberG: 2.4,
      sugarG: 10,
    },
    servings: [
      { name: 'piece', gramsPerUnit: 150, isDefault: true },
      { name: 'g', gramsPerUnit: 1 },
    ],
  },
  {
    slug: 'peanuts',
    diet: VEGAN_JAIN,
    nameEn: 'Peanuts',
    nameHi: 'मूंगफली',
    nameMr: 'शेंगदाणे',
    aliases: ['groundnut', 'moongphali', 'shengdana'],
    nutrients: {
      energyKcal: 567,
      proteinG: 25.8,
      carbsG: 16,
      fatG: 49,
      fiberG: 8.5,
    },
    servings: [
      { name: 'handful', gramsPerUnit: 30, isDefault: true },
      { name: 'spoon', gramsPerUnit: 10 },
      { name: 'g', gramsPerUnit: 1 },
    ],
  },
  {
    slug: 'almonds',
    diet: VEGAN_JAIN,
    nameEn: 'Almonds',
    nameHi: 'बादाम',
    nameMr: 'बदाम',
    aliases: ['badam', 'almond'],
    nutrients: {
      energyKcal: 579,
      proteinG: 21.2,
      carbsG: 22,
      fatG: 50,
      fiberG: 12.5,
    },
    servings: [
      { name: 'piece', gramsPerUnit: 1.2 },
      { name: 'handful', gramsPerUnit: 20, isDefault: true },
      { name: 'g', gramsPerUnit: 1 },
    ],
  },
  {
    slug: 'ghee',
    diet: LACTO_JAIN,
    nameEn: 'Ghee',
    nameHi: 'घी',
    nameMr: 'तुप',
    aliases: ['clarified butter', 'ghee', 'tup'],
    nutrients: { energyKcal: 900, proteinG: 0, carbsG: 0, fatG: 100 },
    servings: [
      { name: 'spoon', gramsPerUnit: 5, isDefault: true },
      { name: 'g', gramsPerUnit: 1 },
    ],
  },
  {
    slug: 'mango-pickle',
    diet: VEGAN,
    nameEn: 'Mango pickle',
    nameHi: 'आम का अचार',
    nameMr: 'आंबा लोणचे',
    aliases: ['achar', 'pickle', 'aam ka achar'],
    nutrients: {
      energyKcal: 120,
      proteinG: 1.0,
      carbsG: 10,
      fatG: 8.0,
      sodiumMg: 1200,
    },
    servings: [
      { name: 'spoon', gramsPerUnit: 15, isDefault: true },
      { name: 'g', gramsPerUnit: 1 },
    ],
  },
  {
    slug: 'papad',
    diet: VEGAN,
    nameEn: 'Papad',
    nameHi: 'पापड़',
    nameMr: 'पापड',
    aliases: ['papad', 'papadum', 'appalam'],
    nutrients: {
      energyKcal: 370,
      proteinG: 18,
      carbsG: 55,
      fatG: 8.0,
      fiberG: 5.0,
      sodiumMg: 1500,
    },
    servings: [
      { name: 'piece', gramsPerUnit: 10, isDefault: true },
      { name: 'g', gramsPerUnit: 1 },
    ],
  },
];

const STREAK_KINDS = [
  {
    code: 'logging',
    titleEn: 'Food logging',
    titleHi: 'खाना लॉग करना',
    titleMr: 'जेवण लॉग करणे',
    description: 'Log at least one meal each day',
  },
  {
    code: 'protein',
    titleEn: 'Protein goal',
    titleHi: 'प्रोटीन लक्ष्य',
    titleMr: 'प्रथिन लक्ष्य',
    description: 'Hit your daily protein target',
  },
  {
    code: 'water',
    titleEn: 'Hydration',
    titleHi: 'पानी',
    titleMr: 'पाणी',
    description: 'Log water intake for the day',
  },
] as const;

const COMPANION_DEFAULT = {
  id: 'default',
  name: 'Mango',
  stage: 1,
  xp: 0,
  mood: 'happy',
  outfitCode: null as string | null,
  roomCode: null as string | null,
};

async function upsertFood(food: FoodSeed): Promise<void> {
  const names = food.servings.map((s) => s.name);
  const defaults = food.servings.filter((s) => s.isDefault).length;
  if (defaults !== 1 || new Set(names).size !== names.length) {
    throw new Error(
      `Seed food "${food.slug}" needs exactly one default unit and unique unit names`,
    );
  }

  const sourceRef = `placeholder:${food.slug}`;
  const existing = await prisma.food.findUnique({
    where: { source_sourceRef: { source: FoodSource.IFCT, sourceRef } },
  });
  if (existing && existing.dataStatus !== 'ESTIMATED') return;

  const row = await prisma.food.upsert({
    where: {
      source_sourceRef: {
        source: FoodSource.IFCT,
        sourceRef,
      },
    },
    create: {
      nameEn: food.nameEn,
      nameHi: food.nameHi,
      nameMr: food.nameMr,
      aliases: food.aliases ?? [],
      ...food.diet,
      source: FoodSource.IFCT,
      sourceRef,
      isVerified: false,
      isIndian: true,
      verificationNote: PLACEHOLDER_NUTRITION_NOTE,
      nutrients: {
        create: food.nutrients,
      },
      servingUnits: {
        create: food.servings.map((s) => ({
          name: s.name,
          gramsPerUnit: s.gramsPerUnit,
          isDefault: s.isDefault ?? false,
        })),
      },
    },
    update: {
      nameEn: food.nameEn,
      nameHi: food.nameHi,
      nameMr: food.nameMr,
      aliases: food.aliases ?? [],
      ...food.diet,
      isVerified: false,
      isIndian: true,
      verificationNote: PLACEHOLDER_NUTRITION_NOTE,
      deletedAt: null,
    },
  });

  await prisma.foodNutrient.upsert({
    where: { foodId: row.id },
    create: { foodId: row.id, ...food.nutrients },
    update: { ...food.nutrients },
  });

  for (const serving of food.servings) {
    await prisma.servingUnit.upsert({
      where: {
        foodId_name: {
          foodId: row.id,
          name: serving.name,
        },
      },
      create: {
        foodId: row.id,
        name: serving.name,
        gramsPerUnit: serving.gramsPerUnit,
        isDefault: serving.isDefault ?? false,
      },
      update: {
        gramsPerUnit: serving.gramsPerUnit,
        isDefault: serving.isDefault ?? false,
      },
    });
  }

  // Remove seeded units no longer listed (only this seeded food; never OFF or user foods).
  await prisma.servingUnit.deleteMany({
    where: {
      foodId: row.id,
      name: { notIn: food.servings.map((s) => s.name) },
    },
  });
}

async function seedStreakKinds(): Promise<void> {
  for (const kind of STREAK_KINDS) {
    await prisma.streakKind.upsert({
      where: { code: kind.code },
      create: { ...kind },
      update: {
        titleEn: kind.titleEn,
        titleHi: kind.titleHi,
        titleMr: kind.titleMr,
        description: kind.description,
      },
    });
  }
}

async function seedCompanionDefault(): Promise<void> {
  await prisma.companionDefault.upsert({
    where: { id: COMPANION_DEFAULT.id },
    create: COMPANION_DEFAULT,
    update: {
      name: COMPANION_DEFAULT.name,
      stage: COMPANION_DEFAULT.stage,
      xp: COMPANION_DEFAULT.xp,
      mood: COMPANION_DEFAULT.mood,
      outfitCode: COMPANION_DEFAULT.outfitCode,
      roomCode: COMPANION_DEFAULT.roomCode,
    },
  });
}

async function main(): Promise<void> {
  console.log(
    `Seeding ${FOODS.length} Indian foods (placeholders, unverified)...`,
  );
  for (const food of FOODS) {
    await upsertFood(food);
  }
  console.log(
    `Seeding ${INDIAN_PLACEHOLDER_FOOD_COUNT} additional Indian foods (placeholders, unverified)...`,
  );
  await seedIndianPlaceholderFoods(prisma);

  console.log('Seeding streak kinds...');
  await seedStreakKinds();

  console.log('Seeding companion defaults...');
  await seedCompanionDefault();

  await seedWorld(prisma);
  await seedPlanning(prisma);
  console.log('Seed complete.');
}

main()
  .catch((err: unknown) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

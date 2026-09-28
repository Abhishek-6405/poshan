import { getGentleHabits } from '@poshan/shared';

const text = (diet: Parameters<typeof getGentleHabits>[0]) =>
  getGentleHabits(diet).join(' ').toLowerCase();

describe('Diet-based gentle habits', () => {
  it.each(['VEGETARIAN', 'JAIN', 'VEGAN'] as const)(
    'never suggests eggs, chicken or fish to %s',
    (diet) => {
      const habits = text(diet);
      expect(habits).not.toMatch(/\beggs?\b/);
      expect(habits).not.toContain('chicken');
      expect(habits).not.toContain('fish');
    },
  );

  it('never suggests paneer, curd, milk or ghee to vegans', () => {
    const habits = text('VEGAN');
    for (const dairy of ['paneer', 'curd', 'milk', 'ghee', 'dahi']) {
      expect(habits).not.toContain(dairy);
    }
    expect(habits).toContain('tofu');
  });

  it('never suggests root vegetables to Jain users', () => {
    const habits = text('JAIN');
    for (const root of [
      'potato',
      'aloo',
      'onion',
      'garlic',
      'carrot',
      'beetroot',
    ]) {
      expect(habits).not.toContain(root);
    }
  });

  it('suggests eggs to eggetarian and non-vegetarian users', () => {
    expect(text('EGGETARIAN')).toContain('eggs');
    expect(text('NON_VEGETARIAN')).toContain('eggs');
  });

  it('uses plant-based suggestions when the diet is unknown', () => {
    const habits = text(null);
    expect(habits).not.toContain('eggs');
    expect(habits).not.toContain('paneer');
    expect(habits).toContain('dal');
  });

  it('always returns the same four habits', () => {
    expect(getGentleHabits('VEGETARIAN')).toHaveLength(4);
  });
});

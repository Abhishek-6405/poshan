import { expect, test, type Page } from '@playwright/test'
import { uniqueEmail } from './test-users'

async function next(page: Page) {
  await page.getByRole('button', { name: 'Next' }).click()
}

test('signup, onboarding, logging, weight and gentle mode', async ({ page }) => {
  // --- Signup ---
  await page.goto('/signup')
  await page.getByLabel('Name').fill('E2E Tester')
  await page.getByLabel('Email').fill(uniqueEmail())
  await page.getByLabel('Password').fill('e2e-password-123')
  await page.getByRole('button', { name: 'Sign up' }).click()
  await expect(page).toHaveURL(/\/onboarding$/)

  // --- Onboarding, one question per screen ---
  await expect(page.getByLabel('Your name')).toHaveValue('E2E Tester')
  await next(page)
  await page.getByRole('checkbox').check()
  await next(page)
  await page.getByLabel('Date of birth').fill('1995-04-12')
  await next(page)
  await page.getByRole('radio', { name: /^Female/ }).click()
  await next(page)
  await page.getByLabel('Height (cm)').fill('162')
  await next(page)
  await page.getByLabel('Weight (kg)').fill('68')
  await next(page)
  await page.getByRole('radio', { name: /Lightly active/ }).click()
  await next(page)
  await page.getByRole('radio', { name: /^Vegetarian/ }).click()
  await next(page)
  await page.getByRole('radio', { name: /Stay where I am/ }).click()
  await next(page)
  await page.getByRole('radio', { name: /^English/ }).click()
  await next(page)
  await page.getByRole('radio', { name: /No, show me the numbers/ }).click()
  await page.getByRole('button', { name: 'Make my plan' }).click()
  await expect(page.getByText(/Your plan is ready/)).toBeVisible()
  await page.getByRole('button', { name: 'Go to Home' }).click()
  await expect(page.getByRole('heading', { name: 'Hello, E2E Tester' })).toBeVisible()

  // --- Search roti and add it to the log ---
  await page.getByRole('link', { name: /Search foods/ }).click()
  await page.getByPlaceholder(/Try roti/).fill('roti')
  await page.getByRole('button', { name: /^Roti/ }).first().click()
  const sheet = page.getByRole('dialog')
  await expect(sheet.getByRole('heading', { name: 'Roti' })).toBeVisible()
  await sheet.getByRole('button', { name: 'Add to log' }).click()
  await expect(page.getByRole('status')).toContainText('XP')

  // --- Today shows it ---
  await page.goto('/today')
  await expect(page.getByText('Roti', { exact: true }).first()).toBeVisible()

  // --- Text logging with a confirm step ---
  await page.getByRole('textbox', { name: /Log by typing/ }).fill('do roti aur ek katori dal')
  await page.getByRole('button', { name: 'Find foods' }).click()
  await expect(page.getByText('Dal tadka', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Log 2 items' }).click()
  await expect(page.getByRole('button', { name: 'Remove Dal tadka' })).toBeVisible()

  // --- Progress: add a weight ---
  await page.goto('/progress')
  await page.getByPlaceholder('kg').fill('67.5')
  await page.getByRole('button', { name: 'Add weight' }).click()
  await expect(page.getByRole('status')).toContainText('Saved')
  await expect(page.getByText(/67\.5 kg/)).toBeVisible()

  // --- Home shows the dashboard with numbers ---
  await page.goto('/')
  await expect(page.getByRole('img', { name: /^Calories:/ })).toBeVisible()
  await expect(page.locator('main')).toContainText('kcal')

  // --- Gentle mode hides calorie, macro and weight numbers everywhere ---
  await page.goto('/profile')
  const gentle = page.getByRole('switch', { name: 'Gentle mode' })
  await gentle.click()
  await expect(gentle).toHaveAttribute('aria-checked', 'true')

  await page.goto('/')
  await expect(page.getByLabel("Today's habits")).toBeVisible()
  await expect(page.locator('main')).not.toContainText('kcal')
  await expect(page.locator('main')).not.toContainText(/\d\s?kg\b/)

  await page.goto('/today')
  await expect(page.getByText('Roti', { exact: true }).first()).toBeVisible()
  await expect(page.locator('main')).not.toContainText('kcal')

  await page.goto('/progress')
  await expect(page.getByText(/Recent weigh-ins/)).toBeVisible()
  await expect(page.locator('main')).not.toContainText(/\d\s?kg\b/)

  await page.goto('/foods')
  await page.getByPlaceholder(/Try roti/).fill('dal')
  await expect(page.getByRole('button', { name: /^Dal tadka/ })).toBeVisible()
  await expect(page.locator('main')).not.toContainText('kcal')
})

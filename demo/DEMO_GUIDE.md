# Poshan beta demo

The final video is `demo/output/poshan-beta-demo.webm`. It runs **4:25.88** at **390 × 844** and is **11,150,104 bytes**. The captions and chapter times below refer to the measured take. This is one recording of a single browser context. It uses one throwaway account created on the local demo database.

## Walkthrough

1. **0:00 · Sign up.** “This is the sign-up form. We will continue with the demo account created in the first pass.” The original submission returned HTTP 201. This final continuous take shows the form and signs in to the same demo account.
2. **0:07 · Onboarding and targets.** “Set up a sample profile, choose an activity level, diet and goal, and see the first daily targets.”
3. **0:22 · Home and weekly nutrition.** “Tour Home, Food Log, the centre logger, Progress and More. See the Thali, weekly nutrition, quests, insights, habits and Santra.” Partial capture. The bottom bar, Santra row, weekly nutrition and daily quests are visible. The full Insights and Habits scroll was not completed.
4. **0:38 · Scan tab.** “The Scan tab groups camera and barcode entry points.”
5. **0:45 · Search and food detail.** “Search the catalogue, open a food, and see portion choices, macro percentages and impact on targets.”
6. **0:57 · Select and log foods.** “Pick two food results and use the Log Foods pill to add both.”
7. **1:07 · Quick Add.** “Enter a food name and macros and see the live calorie estimate.”
8. **1:14 · Library and What fits my day?.** “Open the new budget panel and enter a calorie amount to explore suggestions from the library.” The panel and 250 kcal input are clearly visible. The fresh library returned its empty state, and a follow-up locator caused a skip caption.
9. **1:24 · Describe a meal.** “Type 2 roti and dal, review the matches, then log them.”
10. **1:32 · Photo scan.** “Scan a non-private meal image and review food suggestions.” The app displayed “Photo recognition is unavailable right now.” No scan results are shown.
11. **2:07 · Home after logging.** “See the updated Thali, quests and food logging habit grid.” The Thali and completed logging quest are visible. The habit-grid hold was not captured.
12. **2:20 · Food Log and calendar.** “Review the week strip, meal groups and subtotals, then open the day menu and calendar.”
13. **2:31 · Select meals and copy.** “Select diary entries and show the copy-to-today action.”
14. **2:38 · Save as recipe.** “Turn selected diary food into a prefilled reusable recipe, name it and save.”
15. **2:46 · Recipes.** “Open the saved recipe and log its ingredients separately.”
16. **2:56 · Progress.** “Use the Progress tab to record a demo weigh-in and review the summary and trend.”
17. **3:05 · Beyond calories.** “See the steps and water trackers alongside nutrition insights.”
18. **3:13 · Weekly meal plan.** “See the weekly budget and generate a meal plan for this demo account.”
19. **3:22 · More, Khel and Parivaar.** “Open More and visit the Khel games hub, Parivaar and Me.”
20. **3:37 · Santra’s room.** “Visit the room through its normal page in the beta.”
21. **3:44 · Me, language and theme.** “Switch to Hindi and Marathi, return to English, then preview Dark mode.” The language clicks ran and the recording returned to English. The theme selector timed out before the Dark and Light preview.
22. **3:59 · Privacy and Download my data.** “Read the privacy page and find the data export action for this demo account.”
23. **4:09 · Dark theme on Home and Food Log.** “Look at the Thali and diary in Dark mode before signing out.” The Dark theme selector timed out. Dashboards in Dark mode were not captured.
24. **4:17 · Sign out.** “End the demo account’s session from Me.”

## Known limitations

- **Not in this beta:** the Strategy feature, the newer 3D buddy room branch, and the target-calculation fixes. The recording uses the normal Santra room route with no preview parameter. Hardware-accelerated 3D paths require WebGL where available.
- **Backend:** Auth, logging, recipes, weight, plans, and settings need the local API and its configured Postgres instance. Real photo recognition also needs a working configured AI provider. The recorded sample is a synthetic roti-and-dal image. The live API reported photo recognition unavailable, and the recorder did not enable a mock or restart the API.
- **Demo coverage:** The New Account request succeeded before the final take. The final cut shows the signup form, signs in to the same account and completes onboarding. Download my data is shown as a control. The recorder does not export the account's data.
- **Theme and chapter order:** The Dark pass is placed before sign-out so Home and Food Log stay accessible. In this take the theme controls timed out. The committed recorder includes selector corrections for the partial Home, Library and theme chapters. Those corrections were syntax-checked and were not used to make a second demo account.

## Re-record

Use a checkout containing `demo/record-demo.mjs` with the repo's existing dependencies. Keep the dev servers running on 5173 and 3000. The script stops if the configured database host is not loopback or either server fails its HTTP preflight. Each fresh run creates one new disposable account. If `demo/output` already exists, privately archive the entire folder before starting another recording. It contains a credentials file and must remain outside version control.

```powershell
Set-Location D:\Development\nutrition-coach
$exclude = git rev-parse --git-path info/exclude
if (!(Select-String -LiteralPath $exclude -SimpleMatch '/demo/output/' -Quiet)) {
  Add-Content -LiteralPath $exclude -Value "`n/demo/output/"
}
git check-ignore demo/output/credentials.txt demo/output/poshan-beta-demo.webm
node demo/record-demo.mjs
ffprobe -v error -show_entries format=duration,size -of json demo/output/poshan-beta-demo.webm
```

If Chromium is missing, run `pnpm exec playwright install chromium` before the Node command. Optionally set `POSHAN_DEMO_PHOTO` to the absolute path of a non-private sample image to exercise the configured provider with a photo. The recorder does not load the existing Playwright test configuration, setup or teardown.

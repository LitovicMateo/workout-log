# Workout Log

A personal workout, cardio and meal log that installs on your phone. It's a static
web app on GitHub Pages; your data lives in your own Supabase project, readable only
by your account.

**Status: all 5 build steps done.** Sign-in, offline app shell, sync, bike and walk
logging, strength workouts, food logging, trends and CSV export work.

### Trends (History → Trends)

One time range (4 weeks to 1 year) scopes every card:

- **Weight**: a smoothed trend line over the raw weigh-ins. Each day moves the trend 10%
  toward the scale, so water swings don't hide the real direction. Also shows the change
  over the period and a kg/week rate fitted to the weigh-ins. Weigh in from Today.
- **Calories**: food eaten per day (per week, averaged, for 6 months and longer), with
  your target as a dashed line. Days with nothing logged are left blank instead of
  counted as 0 kcal, and the averages only use logged days.
- **Strength**: workouts and hard sets per week, plus weekly sets per muscle. A set counts
  1 for the muscles an exercise targets and 0.5 for the ones that assist; warm-ups don't
  count.
- **Bike power**: average watts per ride, with best, average and how your latest rides
  compare with your first ones in the period.

Every chart can be touched or hovered for exact values, and has a "Show as table" view.

### Export (Settings → Export)

CSV files, UTF-8, which open in a spreadsheet:

- **Strength** in Strong's column order: `Date, Workout Name, Duration, Exercise Name,
  Set Order, Weight, Reps, Distance, Seconds, Notes, Workout Notes, RPE`. There is one row
  per completed set, weights in kg and distance in km, and warm-up sets are numbered `W`.
  Hevy and most other trackers import this format. The header comes from users' posts,
  not from Strong's own documentation, so check one import before relying on it.
- **Rides and walks**, **food log** and **weight**, each in their own file.

On iPhone the file opens the share sheet (save to Files, AirDrop and so on); elsewhere it
downloads.

### Food

- **Scanning:** the camera reads EAN-13, EAN-8 and UPC codes. Android Chrome has a
  built-in barcode detector; on iPhone the app loads ZXing compiled to WebAssembly
  (about 420 KB, from this app, not a CDN) the first time you scan, then keeps it
  cached. A code must read the same in two frames and pass its check digit, which
  weeds out misreads. You can also type the numbers.
- **Lookup:** foods you have scanned before come from your phone, even offline. New
  barcodes are looked up on [Open Food Facts](https://world.openfoodfacts.org), and the
  product is saved to your foods. Not found? Enter it once from the label (per 100 g or
  per serving) and it is saved for next time.
- **Search:** your saved foods as you type; Open Food Facts when you tap Search (its
  limit is 10 searches a minute, so it never searches on each keystroke). Accents are
  ignored, so "cokolada" finds "Čokolada" and "duvec" finds "Đuveč".
- **Logging:** grams or a portion (a serving, a whole small pack, or portions you add),
  per meal and day. Recent foods remember the amount you had last time, for one-tap
  logging. Quick add takes just calories. An empty meal offers to copy the same meal
  from the day before. Tap a meal's name to fold it to its calories, macros and share of your daily
  calorie and protein targets; it
  stays folded on every day until you open it again.
- **Favorites:** your go-to foods, kept without logging anything. Recipes → Favorite ingredients lets
  you scan one product after another (the camera stays open, and each scan is added with
  a short confirmation), search, or enter a food from its label. You can also star a
  food on its page. Favorites sit at the top of Add food with one-tap logging at the
  amount you had last time, and first in the meal builder, which can scan too. Foods
  you eat often but haven't starred are suggested underneath. The pencil next to a food
  (here or on its page) changes its name and brand; days already logged keep the old name.
- **Meals:** combine foods into a saved meal (Today → Meal, Add food → Create a meal, or Recipes → + New; from
  Recipes it is only saved, not logged), with the amounts
  you usually have. One tap logs the whole meal as a single row on the day; open it to
  untick what you skipped or change an amount just for that time. A logged meal keeps
  its own copy of the ingredients, so editing the saved meal later never changes past
  days. In the database a saved meal is a `recipe`, so it can't be confused with the
  breakfast/lunch slot.
- **Recipes:** Food has two tabs in the bottom bar: Diary (what you ate) and Recipes. Recipes shows each saved meal as a recipe, with an Ingredients tab
  (amounts, tick them off as you go) and a Steps tab. Steps that use the oven get a warm
  orange border, glowing when it's the step you're on; the oven toggle is guessed from
  the text (bake, oven, 180 °C, peći, pećnica) and can be switched. The screen stays on
  while the steps are open. Tag recipes (simple, breakfast, christmas…: pick earlier
  tags or type new ones) and the Recipes tab gets a search box (name, tags or
  ingredients, accents ignored) and tag chips to filter by; picking two shows recipes
  with both.
- **Todoist:** connect it once in Settings (paste your API token from Todoist → Settings →
  Integrations → Developer, pick a project). A recipe then has **Send to Todoist**: each
  ingredient becomes a task, and one that's already open on the list gets its amount
  raised instead of a second task (the app tags its tasks' descriptions so it can find
  them). Ticked ingredients are left out, and the same food twice in a recipe is one line.
  The token stays on that phone (localStorage), is never synced, and is removed on sign-out.
  Without it, **Copy for Todoist** puts the list on the clipboard (paste into Add task and
  choose "Add N tasks") and **Share list** sends it to any app.
- **Budget:** set daily calorie and protein targets in Settings. Calories burned in
  logged workouts are added to the day, so a 300 kcal ride means 300 kcal more to eat.
- A food with a barcode gets an id derived from that barcode, so scanning the same new
  product on two phones, or by two people, gives one row, not a sync conflict.
- **Family sharing:** foods (with favorites), recipes and their ingredients are one
  library for everyone in the `family` table: anyone can add, edit, tag, star or delete,
  and everyone sees it. The food log, workouts, cardio, body weight and targets stay
  private. Logged meals keep their own copy of names and nutrition, so editing a shared
  food or recipe never changes anyone's history.

### Strength workouts

- **Exercises:** the 887 exercises of free-exercise-db 1.1.0 ship with the app
  (`public/data/exercises.json`), so search works offline. Pictures load from jsDelivr
  and are cached after the first view. Add your own exercises from the picker.
- **Routines:** saved lists of exercises with target sets, reps and a starting weight.
- **Logging:** each set shows what you did last time. Ticking an empty set copies those
  numbers. Tap the set number to mark it warm-up (W), drop (D) or failure (F). Ticking
  starts the rest timer (90 s; ±15 changes it and is remembered). A set that beats your
  best estimated 1RM (Epley) is marked **Record**.
- **Calories:** 2024 Compendium MET × body weight × duration, with active kcal using
  MET − 1. The app suggests the session type from your pace, effort and exercises; you
  can change it before saving.

### Calculations (`src/calc/`, unit tested)

- **Bike:** average W = console kcal × 4184 × efficiency ÷ seconds (efficiency 24% by
  default, adjustable in Settings). Active kcal = console kcal − 1 kcal per kg per hour.
  An ACSM cycling estimate is shown alongside as a cross-check.
- **Walk:** ACSM walking equation, VO₂ = 3.5 + 0.1·S + 1.8·S·grade, with grade =
  climb ÷ distance. Active kcal leaves out the resting 3.5. Speeds outside 3–6 km/h
  are flagged, and the 2024 Compendium value is shown instead.

### Sync (`src/db/sync.ts`)

Every write goes to IndexedDB plus an outbox, in one transaction. Sync pushes the
outbox (upsert, without `updated_at`, so the server clock stamps it), then pulls each
table's rows changed since that table's cursor. Rows with unpushed local edits keep
the local version. Sync runs on start, 1.5 s after a write, when the phone comes back
online, when the app returns to the foreground, and every 5 minutes.

## How it fits together

| Piece | Where | Public? |
| --- | --- | --- |
| App code, icons, manifest | GitHub Pages | Yes. It contains no data and no secrets. |
| Your rows | Supabase Postgres | No. Row-level security allows `user_id = auth.uid()` only. |
| Working copy of your rows | IndexedDB on the phone | Only on your phone. The app reads and writes here first, so it works offline. |

The Supabase **publishable (anon) key** ends up in the bundle. That's by design: on
its own it can't read anything, because every table has row-level security.

## One-time setup

### 1. Supabase (about 10 minutes)

1. Create a free project at supabase.com.
2. **SQL Editor** → paste and run [`supabase/schema.sql`](supabase/schema.sql).
   If you ran it before build step 3, also run
   [`supabase/migrations/002_sets_done.sql`](supabase/migrations/002_sets_done.sql).
   [`003_fk_indexes.sql`](supabase/migrations/003_fk_indexes.sql) adds indexes to
   databases set up before the trends step; it's optional, for speed only.
   [`004_meals_favorites.sql`](supabase/migrations/004_meals_favorites.sql) adds
   favorites and saved meals to databases set up before that feature. Run it before
   deploying the version that has them, or syncing fails.
   [`005_recipe_steps.sql`](supabase/migrations/005_recipe_steps.sql) adds recipe steps;
   the same applies, and for [`006_recipe_tags.sql`](supabase/migrations/006_recipe_tags.sql)
   and [`007_family_sharing.sql`](supabase/migrations/007_family_sharing.sql).
   Settings → Status tells you if it is missing.
3. **Authentication → Users → Add user → Create new user**. Enter your email,
   tick *Auto confirm user*. You won't need the password. Do the same for anyone else
   who should use the app, then add them to the family so they share foods and recipes
   (SQL editor): `insert into public.family (user_id) select id from auth.users where email = '…';`
   Until then they only see their own. Their log, workouts and body data stay private
   either way. Supabase's built-in mailer may only deliver codes to members of your
   Supabase organization; for anyone else, set up your own SMTP under
   **Authentication → Emails → SMTP Settings**.
4. **Authentication → Sign In / Providers**: turn off **Allow new users to sign up**.
   The app already refuses to create accounts; this closes the door on the server too.
5. **Authentication → Emails → Magic Link** template: make the email show the code,
   for example `<p>Your code: <b>{{ .Token }}</b></p>`. The app signs in with
   the code, never the link. On iPhone a link would open in Safari, which keeps its
   storage apart from the installed app.
6. **Project Settings → API Keys**: copy the **Project URL** and the
   **publishable key** (older projects call it the *anon public* key).

Supabase's built-in email sender only sends a few emails an hour. That's plenty for one
person signing in now and then.

### 2. Run it locally

```powershell
Copy-Item .env.example .env.local   # then paste in the URL and key
npm install
npm run dev
```

With no `.env.local`, the dev server still starts and offers **Look around without
signing in**. That button is left out of production builds.

### 3. GitHub Pages

1. Create a repository and push this folder to `main`. On a free GitHub plan the
   repository must be **public** for Pages. That's fine: the code holds no secrets.
2. **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. **Settings → Secrets and variables → Actions → Variables** tab → add
   `SUPABASE_URL` and `SUPABASE_KEY`.
4. Push, or run the **Deploy to GitHub Pages** workflow by hand. The site appears at
   `https://<user>.github.io/<repo>/`.
5. Optional: in Supabase **Authentication → URL Configuration**, set the Site URL to
   that address.
6. Optional: to send uncaught errors to Project Hub, add a `HUB_INGEST_KEY` variable with
   the `workout-log` project's ingest key from the hub's settings page. Like the Supabase
   key it ends up in the public bundle; all it allows is sending error reports.

### 4. Put it on your phone

- **Android (Chrome):** open the site → menu ⋮ → **Install app**.
- **iPhone (Safari):** open the site → Share → **Add to Home Screen**.

Open it from the home screen, enter your email, then type the 6-digit code from
the email. You stay signed in after that. **Settings** in the app checks that the
database, storage and install are all set up.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server with hot reload |
| `npm run build` | Type-check, then build to `dist/` |
| `npm run preview` | Serve the built `dist/` locally |
| `npm test` | Run the calculation unit tests |
| `npm run icons` | Redraw the app icons in `public/icons/` |

On Windows, keep the project in a short path such as `C:\code\workout-log`. Very long
paths break `npm run build` (the 260-character path limit).

## Layout

```
src/
  main.tsx            entry: fonts, styles, service worker
  app.tsx             auth gate, header, tab bar, update and offline banners
  lib/supabase.ts     client; null when the build has no settings
  lib/auth.ts         email-code sign-in, offline session fallback
  lib/router.ts       hash routes (#/today, #/train, …), safe on Pages
  lib/device.ts       service worker updates, online state, persistent storage
  lib/rest.ts         rest timer (vibrate + beep)
  food/               Open Food Facts client, nutrition maths, barcode scanner
  db/food.ts          foods, the food log, recent foods, search
  db/trends.ts        trend queries, weigh-ins, CSV export
  trends/             trend maths (tested) and the SVG chart components
  calc/               bike, walk and strength formulas, with tests
  exercises/          catalog loading, filters, set formatting
  db/strength.ts      workouts, sets, routines, history and records
  db/types.ts         row types mirroring schema.sql
  db/local.ts         Dexie (IndexedDB) tables + outbox for sync
  views/              Today, Train, Workout, Exercises, Cardio, Food, Scan, History,
                      Trends, Settings, SignIn
supabase/schema.sql   tables, RLS, updated_at triggers, grants
supabase/migrations/  changes for databases set up with an older schema
scripts/make-icons.mjs  dependency-free PNG icon generator
```

## Data sources and licences

- Food: [Open Food Facts](https://world.openfoodfacts.org), ODbL. Credited on the Food tab and in Settings.
- Barcode reading on iPhone: [barcode-detector](https://github.com/Sec-ant/barcode-detector) and [zxing-wasm](https://github.com/Sec-ant/zxing-wasm) (MIT), built on zxing-cpp (Apache-2.0).
- Exercises: [free-exercise-db](https://github.com/yuhonas/free-exercise-db), public domain (images may not be).

# Backend

This folder has the SplitRoof API (Node.js and Express). It checks the user's Firebase ID token, reads and writes Cloud Firestore with the Firebase Admin SDK, does all the money math (splits, balances, debts, budgets) and runs the household assistant.

## Run it locally

CI uses Node 24, so use that if you can.

```
cd backend
npm install
cp .env.example .env
```

Fill in `.env` (see the table below), then:

```
npm run dev
```

The API runs on http://localhost:3000. Check it with http://localhost:3000/api/health, it should show `{"status":"ok"}`. `npm start` runs it without nodemon, the same way Render does. There's no build step for the backend, Render just runs `npm ci` and then `npm start`.

### What goes in .env

| Variable | What it's for | Where to get it |
|---|---|---|
| `PORT` | The port the API listens on. 3000 if empty | Leave it as 3000 |
| `ALLOWED_ORIGINS` | Front end sites that can call the API from the browser (CORS), comma separated. If it's empty only `http://localhost:5173` is allowed | Leave it as `http://localhost:5173` for local. On Render it also has the test bed URL |
| `FIREBASE_PROJECT_ID` | Firebase Admin service account | Ask Mohammed A |
| `FIREBASE_CLIENT_EMAIL` | Firebase Admin service account | Ask Mohammed A |
| `FIREBASE_PRIVATE_KEY` | Firebase Admin service account. Put it on one line with `\n` where the line breaks are | Ask Mohammed A |
| `ANTHROPIC_API_KEY` | The household assistant | It's only on Render and in Alex's own `.env`. You don't need it, see below |
| `ANTHROPIC_MODEL` | The model the assistant uses. Optional, empty means `claude-haiku-5-5` | Leave it empty |

The three Firebase values are required. The API won't start without all three (`src/config/firebase.js` throws "Missing Firebase env vars"). Never put them in Git or the chat.

Without `ANTHROPIC_API_KEY` the API still starts and everything works except the assistant, which answers with a 503 and "The assistant is not available right now. Please try again later."

## Tests

```
cd backend
npm test
```

This runs Jest with Supertest (`jest --runInBand`). The tests mock Firebase and use a fake assistant model, so you don't need a `.env` or any keys to run them. The same tests run in CI on every pull request.

## Where things go

- `src/server.js` loads `.env` and starts the server on `PORT`
- `src/app.js` sets up helmet, CORS and JSON, defines `/api/health` and `/api/me`, adds the `/api/auth` and `/api/households` routes, then the 404 and error handlers
- `src/config/firebase.js` starts the Firebase Admin SDK and exports the Firestore database
- `src/middleware/auth.js` `requireAuth` checks the `Authorization: Bearer <token>` Firebase ID token. 401 if it's missing or not valid. The decoded token goes on `req.user`
- `src/middleware/household.js` `requireHouseholdMember` runs after `requireAuth`. 404 if the household doesn't exist, 403 if you're not a member. The household goes on `req.household`
- `src/middleware/error.js` 404 and error responses as `{ "error": "message" }`. Server errors (500) are logged and the user gets a general message
- `src/routes/auth.js` the sign up profile route
- `src/routes/households.js` every household route and its handler: households, categories, members, expenses, debts, balances, settlements, budgets and the assistant
- `src/controllers/authController.js` `saveProfile` for the sign up profile route
- `src/services/` the math and helpers, no Express in here:
  - `splitService.js` equal and percent splits in cents
  - `balanceService.js` running balances
  - `debtService.js` who owes who between two members
  - `suggestedService.js` suggested payments to settle up
  - `owedService.js` what each person still owes one user
  - `spendingService.js` spending for a month, by category and by member
  - `budgetService.js` the budget limit for a month, budget status and budget pace
  - `userService.js` saves the user profile
  - `assistantService.js` the assistant's read only functions and its answers
  - `assistantModel.js` the only file that calls Anthropic
- `tests/` the Jest and Supertest tests. `tests/helpers/` has fake Firestore helpers and `tests/fakeAssistantModel.js` is the fake model

## API endpoints

Every route except `/api/health` needs `Authorization: Bearer <Firebase ID token>`. Errors come back as `{ "error": "message" }`. Money is always in integer cents.

| Method | Path | Checks | What it does |
|---|---|---|---|
| GET | `/api/health` | none | Returns `{"status":"ok"}` |
| GET | `/api/me` | signed in | Returns the signed in user's `uid` |
| POST | `/api/auth/profile` | signed in | Saves the username and email after sign up. Username is required, 30 characters max, unique ignoring capitals (409 if taken) |
| POST | `/api/households` | signed in | Creates a household with `{ name }`. You become its admin and it becomes your current household |
| POST | `/api/households/join` | signed in | Joins a household with `{ inviteCode }`. 404 for a wrong code, 400 if it already has 6 members |
| GET | `/api/households/current` | member | Dashboard data for your current household: user, household, members, this month's spending (total, by category, by member), budget status and your balance. If you're not in a household yet it returns `household: null` and an empty `members` list, which the app uses to show the create or join screen |
| GET | `/api/households/:householdId` | member | The household's name, admin, members and invite code |
| GET | `/api/households/:householdId/categories` | member | The six default categories, then the household's custom ones |
| POST | `/api/households/:householdId/categories` | member, admin only | Adds a custom category with `{ name }`. 403 if you're not the admin, 409 if the name already exists (ignoring capitals) |
| GET | `/api/households/:householdId/members` | member | Each member's `uid` and `username` |
| GET | `/api/households/:householdId/expenses` | member | The 50 newest expenses, newest date first |
| POST | `/api/households/:householdId/expenses` | member | Adds an expense with an equal, custom amount or percent split |
| GET | `/api/households/:householdId/debts` | member | Who owes who between every two members, after payments |
| GET | `/api/households/:householdId/balances` | member | Each member's running balance |
| GET | `/api/households/:householdId/suggested-payments` | member | Suggested payments to settle up the household |
| GET | `/api/households/:householdId/owed-to-me` | member | Who owes you and how much |
| GET | `/api/households/:householdId/amounts-owed` | member | Who owes you, who you owe, your suggested payments and your payments (Suggested payments, to check which payments can open Settle Up) |
| GET | `/api/households/:householdId/balance-summary` | member | Your net balance, direct debts, suggested payments, your expenses, payments and a breakdown (Settle Up and What do I owe) |
| POST | `/api/households/:householdId/settlements` | member, payer or receiver | Records a payment. Rules are in [docs/data-model.md](../docs/data-model.md#6-settlements) |
| GET | `/api/households/:householdId/settlements` | member | Every payment in the household, newest date first |
| GET | `/api/households/:householdId/budgets` | member | Saved budgets. `?month=YYYY-MM` keeps one month |
| POST | `/api/households/:householdId/budgets` | member | Saves `{ category, month, limitCents }`. Updates the budget if that category and month already has one. Any member can do this, not only the admin |
| GET | `/api/households/:householdId/budget-progress` | member | Spent, limit and what's left for each category this month (Toronto time) |
| POST | `/api/households/:householdId/assistant` | member | Answers `{ question }` (500 characters max) with `{ answer }`. Read only |

"signed in" is `requireAuth`. "member" is `requireAuth` and then `requireHouseholdMember` (for `/current` it uses your `currentHouseholdId`). The routes are at the bottom of `src/routes/households.js`.

The field names and rules for each collection are in [docs/data-model.md](../docs/data-model.md).

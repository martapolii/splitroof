# Frontend

This folder has the SplitRoof React app (Vite and React Router). It signs users in with Firebase Authentication and gets all its data from the Express API in `backend/`.

## Run it locally

CI uses Node 24, so use that if you can. Start the back end first (see [backend/README.md](../backend/README.md)), the app calls it for everything, sign up included (sign up saves your username through the API and removes the new account if that fails).

```
cd frontend
npm install
cp .env.example .env
```

Fill in `.env` (see the table below), then:

```
npm run dev
```

The app runs on http://localhost:5173. `npm run build` makes the same build Vercel deploys, in `dist/`. `npm run preview` serves that build so you can check it.

### What goes in .env

Vite only gives the browser variables that start with `VITE_`.

| Variable | What it's for | Where to get it |
|---|---|---|
| `VITE_API_URL` | Where the API is. `http://localhost:3000` if empty | Leave it as `http://localhost:3000` for local |
| `VITE_FIREBASE_API_KEY` | Firebase web app config | Firebase console, project settings. Ask Mohammed A if you don't have access |
| `VITE_FIREBASE_AUTH_DOMAIN` | Firebase web app config | Same |
| `VITE_FIREBASE_PROJECT_ID` | Firebase web app config | Same |
| `VITE_FIREBASE_STORAGE_BUCKET` | Firebase web app config | Same |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Firebase web app config | Same |
| `VITE_FIREBASE_APP_ID` | Firebase web app config | Same |

If the Firebase values are missing the app still opens, but sign up and log in show "Firebase config is missing. Copy .env.example to .env and fill in the VITE_FIREBASE_ values."

## Tests and lint

```
cd frontend
npm test -- --watchAll=false
npm run lint
```

`npm test` runs Jest with React Testing Library in jsdom. The test files sit next to the code they test as `*.test.jsx`. CI runs the same `npm test -- --watchAll=false` on every pull request. `npm run lint` runs oxlint (rules in `.oxlintrc.json`). CI doesn't run it, so run it yourself before you open a pull request.

## Where things go

- `src/main.jsx` applies the saved theme and starts the app inside React Router
- `src/App.jsx` the routes (see the table below). Pages after sign in get the header
- `src/pages/` one file per screen. Most have their own `.css` file next to them, and Login and Sign Up share `Auth.css`
- `src/components/` pieces of a screen. Most are only used by one screen. The shared ones are `Hero`, `NoHouseholdPanel` and `CategoryProgress`
- `src/api.js` `apiFetch()` for every call to the Express API (it adds the Firebase ID token), plus `HouseholdAPI`, `BudgetAPI`, `AssistantAPI` and `AuthAPI` (sign up and log in with Firebase)
- `src/firebase.js` the Firebase app and `auth`
- `src/categories.js` the six default categories
- `src/utils/budgetStatus.js` the warning at 90% and over at 100%
- `src/utils/expenseSplit.js` money and percent helpers for the expense form
- `src/utils/formatMoney.js` shows cents as dollars, like `$12.50`
- `src/utils/theme.js` the color and dark themes, saved in the browser
- `src/index.css` global styles and colours
- `src/setupTests.js` and `jest.config.js` the test setup
- `.oxlintrc.json` the lint rules
- `vercel.json` sends every URL to the app so pages load directly on the test bed

## Routes

| Path | Page | What it shows |
|---|---|---|
| `/login` | `Login` | Log in. Anyone can open it |
| `/signup` | `SignUp` | Create an account. Anyone can open it |
| `/dashboard` | `Dashboard` | This month's spending, budget status and your balance |
| `/expenses/new` | `AddExpense` | Add an expense and split it, plus recent expenses |
| `/balances` | `Balances` | Everyone's running balance |
| `/owed` | `WhoOwesMe` | Who owes you |
| `/what-i-owe` | `WhatDoIOwe` | Who you owe |
| `/suggested-payments` | `SuggestedPayments` | Suggested payments to settle up |
| `/settle` | `SettleUp` | Record a payment |
| `/settlement-history` | `SettlementHistory` | Every payment in the household |
| `/budgets` | `Budgets` | Set a monthly budget for each category |
| `/budget-progress` | `BudgetProgress` | Spent, limit and what's left for each category this month |
| `/household` | `Household` | Create or join a household, the members and the invite code |
| `/assistant` | `Assistant` | Ask the household assistant a question |

Every page except `/login` and `/signup` needs a signed in user and shows the header. If you're not signed in you go to `/login`. Any other URL also goes to `/login`.

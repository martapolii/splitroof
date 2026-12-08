# SplitRoof

[![SplitRoof CI Tests](https://github.com/martapolii/splitroof/actions/workflows/ci.yml/badge.svg)](https://github.com/martapolii/splitroof/actions/workflows/ci.yml)

SplitRoof is a web app for roommates and couples who share household costs. You create a household or join one with an invite code, add shared expenses and split them, see who owes who, record payments between members, set monthly budgets for each category and ask the household assistant questions about your household's money. It works on a phone or a computer.

Live test bed: https://splitroof.vercel.app (the front end is on Vercel and the API is on Render)

New to SplitRoof? The step by step [user guide](docs/user-guide.md) shows every screen with pictures.

## Project

- Course: COMP 231 Software Development Project I
- Team: Eightfold, Group 1
- Project board: [GitHub Project](https://github.com/users/martapolii/projects/6)
- Where we are: Iteration 3 (Dec 8 to 13, 2026), finishing the Iteration 2 tasks that are still open before the Release 1.0 demo

## What's built

- Sign up, log in and log out with an email and password (Firebase Authentication)
- Create a household or join one with its 8 character invite code. A household has up to 6 members
- Household page with the members and the invite code
- Add an expense and split it equally between the people you pick, by custom amounts or by percent
- Dashboard with this month's spending (total, by category and by member), the budget status and your balance
- Balances, Who owes me, What do I owe and Suggested payments
- Settle up: record a payment for all or part of a debt. It's only a record, no real money moves
- Settlement history
- Monthly budgets for each category, and a Budget progress page with a warning at 90% and over at 100%
- Household assistant: ask a question about your household's money in plain English. It can only read data, it never adds, changes or deletes anything
- Color and dark themes (dark is the default)

Custom categories can be added through the API by the household admin (`POST /api/households/:householdId/categories`), but there is no screen for it yet. That screen is HA5 Add a Custom Category, planned for Iteration 4.

## Tech stack

| Part | What we use |
|---|---|
| Front end | React 19, React Router, Vite, Firebase Authentication (Web SDK). Hosted on Vercel |
| Back end | Node.js, Express 5, helmet, cors, Firebase Admin SDK. Hosted on Render |
| Database | Cloud Firestore |
| Household assistant | Anthropic Claude through `@anthropic-ai/sdk` (model `claude-haiku-5-5` unless `ANTHROPIC_MODEL` is set) |
| Tests | Jest, Supertest (API), React Testing Library (UI) |
| Lint | oxlint (front end) |
| CI | GitHub Actions |

How sign in works: the browser signs up and logs in with Firebase Authentication, so passwords never reach our API or Firestore. Every API call sends the user's Firebase ID token as `Authorization: Bearer <token>` and the API checks it with the Firebase Admin SDK. The browser never reads or writes Firestore itself (`firestore.rules` blocks it), all data goes through the API.

## Five unit-tested methods

These are the five methods we show at the end of the Release 1.0 demo. Each one has its own unit tests, run with `npm test` in backend.

| # | Method | What it does | Unit tests |
|---|---|---|---|
| 1 | [`splitEqualExpense`](backend/src/services/splitService.js#L23) | Splits an expense evenly in cents between the people picked. The payer gets the first leftover cent, then the others in the order they were picked | [equalSplit.test.js](backend/tests/equalSplit.test.js) |
| 2 | [`runningBalances`](backend/src/services/balanceService.js#L25) | Works out each member's running balance from the household's expenses and recorded payments | [balance.test.js](backend/tests/balance.test.js) |
| 3 | [`debtsBetweenMembers`](backend/src/services/debtService.js#L60) | Works out who owes who, netting debts that go both ways and taking off recorded payments | [debts.test.js](backend/tests/debts.test.js), [debtCycles.test.js](backend/tests/debtCycles.test.js) |
| 4 | [`suggestedPayments`](backend/src/services/suggestedService.js#L71) | Finds the fewest payments that settle the whole household | [suggestedPayments.test.js](backend/tests/suggestedPayments.test.js) |
| 5 | [`budgetStatus`](backend/src/services/budgetService.js#L68) | Gives each category's spending for the month, its budget limit and what's left, using the newest budget set for that month or an earlier one | [budgetService.test.js](backend/tests/budgetService.test.js) |

## Repository structure

```text
frontend/            React app. Tests sit next to the code as *.test.jsx (20 files)
backend/             Express API. Tests are in backend/tests (29 files)
docs/                Data model, the user guide and the team guide
tests/               Only a README, the real tests are in backend/tests and frontend/src
.github/workflows/   CI and the workflow that closes tasks when a pull request is merged into dev
firestore.rules      Blocks all browser access to Firestore
firebase.json        Firebase CLI config for the rules (project in .firebaserc)
```

## Branches

- `main` is the default branch. dev is merged into main at the end of each iteration (Iteration 1 in PR #198, Iteration 2 in PR #298)
- `dev` is where all task work goes, by pull request. Nobody works on main directly
- Each task gets its own branch off dev, named like `frontend/89-budget-progress` or `backend/84-settlement-api`

## Running it locally

- Back end: install, `.env` and run steps are in [backend/README.md](backend/README.md)
- Front end: install, `.env` and run steps are in [frontend/README.md](frontend/README.md)

Start the back end first, the front end calls it on http://localhost:3000.

## Development workflow

1. Take your task on the [GitHub Project](https://github.com/users/martapolii/projects/6) and set it to In progress
2. Make a branch off dev for the task
3. Make the change and add or update tests for it
4. Open a pull request into dev, link the task in its Development box and pick a reviewer
5. Once the checks are green and a teammate approved it, Alex merges it into dev. The linked task closes by itself, then you put in your Actual hours

The step by step version with pictures is in [docs/how-we-work.md](docs/how-we-work.md).

Do not commit passwords, API keys, Firebase credentials, or other secrets. Use environment variables for local and deployed configuration.

## CI

`.github/workflows/ci.yml` runs on every push and pull request to main and dev, on Node 24:

- Back end: `npm ci` and `npm test`
- A check that the API starts: it starts the real server with a throwaway Firebase key and calls `/api/health`
- Front end: `npm ci` and `npm test -- --watchAll=false`

CI doesn't run the linter, so run `npm run lint` in frontend yourself before you open a pull request.

`.github/workflows/close-tasks-on-dev.yml` runs when a pull request is merged into dev. It closes the tasks linked in the pull request's Development box or named in the description with `Closes #N`, `Fixes #N` or `Resolves #N`. GitHub only does this by itself for merges into main. "Part of #N" doesn't close anything.

## Scope exclusions for Release 1.0

The current scope does not include native mobile apps, bank or payment integration, real payments, multiple currencies, receipt OCR, notifications, recurring expenses, social login, or a separate administrator console.

## Team

| Member | GitHub | Role |
|---|---|---|
| Alex Kachur | AlexKachur98 | Agile Customer |
| Marta Polishchuk | martapolii | Project Manager and Scrum Master |
| Sean Gowans | seangowans32 | Front end |
| Harkaran Singh Dhillon | Hdhillon2000 | Front end |
| Brianna Dionisio | bdionis2 | Front end and QA |
| Mohammad Baig | MSaadB | QA |
| Mohammed Aljaroudi | maljaroudi1 | Back end and authentication |
| Fatima Dabbous | fdebugging | Back end |
| Mitchel Lymer | mitchlymer | Back end |

## License

License to be decided by the team before release.

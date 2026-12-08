# Firestore Data Model

This document defines the official Firestore collection names, document structures, and field names used by SplitRoof.

**Important:** Use these exact names in the API, frontend, and tests. Do not introduce new collection or field names without updating this document.

## Table of Contents

1. [Overview](#1-overview)
2. [Global Data Rules](#2-global-data-rules)
3. [Users](#3-users)
4. [Households](#4-households)
5. [Expenses](#5-expenses)
6. [Settlements](#6-settlements)
7. [Budgets](#7-budgets)

---

## 1. Overview

Firestore is the database used by SplitRoof.

| Term | Meaning |
|---|---|
| Collection | A group of records, similar to a database table |
| Document | One record inside a collection |
| Field | A value stored inside a document |

SplitRoof has **five collections**:

| Collection | Description |
|---|---|
| `users` | One person with an account |
| `households` | One group of roommates sharing costs |
| `expenses` | One shared purchase |
| `settlements` | One payment from one roommate to another |
| `budgets` | One spending limit for a category in a month |

---

## 2. Global Data Rules

These rules apply to every collection.

### Authentication

- Passwords are **not stored in Firestore**. Firebase Authentication manages passwords.
- The `users` document ID must be the person's Firebase Auth UID.
- Do not generate a random ID for user documents.

### Access

- The browser never reads or writes Firestore. `firestore.rules` denies everything (`allow read, write: if false`).
- The browser only uses Firebase Authentication. All data goes through the Express API, which uses the Firebase Admin SDK (the Admin SDK skips the rules).

### Household Membership

- A person can belong to more than one household.
- `memberIds` on a household lists everyone who belongs to it.
- `currentHouseholdId` stores the household the person is currently using.
- Creating or joining a household sets `currentHouseholdId` to that household. It does not remove the person from households they already belong to.
- If the person has not joined a household, `currentHouseholdId` must be `null`. A new account starts with `null`.
- There is no route to leave a household or remove a member yet, so nothing sets `currentHouseholdId` back to `null`. It only changes when the person creates or joins another household.

### Balances

- Do not store balances in Firestore.
- Who owes whom must be calculated from expenses and settlements.

### Money and Currency

SplitRoof uses Canadian dollars (CAD).

**All monetary values must be stored as integer cents.**

| Amount | Stored Value |
|---|---:|
| $5.00 | `500` |
| $12.50 | `1250` |
| $300.00 | `30000` |

Rules:

- Expenses and settlements must be at least `1` cent.
- Budget limits can be `0` or greater. A limit of `0` means no budget.
- Each person's share must be stored in cents.
- The sum of all shares must equal the expense's `amountCents`.

**Example: Equal split of $10.00 between three people, Person 1 paid**

| Member | Share |
|---|---:|
| Person 1 (payer) | 334 cents |
| Person 2 | 333 cents |
| Person 3 | 333 cents |
| **Total** | **1,000 cents** |

An equal split only covers the members picked in the request (`memberIds` in the request body), not the whole household. Any leftover cents go one each to the payer first (if the payer is in the split), then to the others in the order they were picked (`backend/src/services/splitService.js`). Percent splits round the same way, see [Expenses](#5-expenses).

### Dates

Dates are stored as plain text, not timestamps.

| Field | Format | Example |
|---|---|---|
| Expense date | `YYYY-MM-DD` | `2026-11-13` |
| Settlement date | `YYYY-MM-DD` | `2026-11-13` |
| Budget month | `YYYY-MM` | `2026-11` |

This prevents time zone differences from changing the calendar day selected by the user.

### Categories

The six default categories are `Rent`, `Utilities`, `Groceries`, `Household`, `Entertainment`, and `Other`.

`GET /api/households/:householdId/categories` returns `{"categories": [...]}` to household members. It lists the six defaults first, followed by the household's saved custom names. Expense and budget requests use the exact listed name after trimming whitespace.

Only the Household Admin can add a custom category, with `POST /api/households/:householdId/categories` and `{"name": "Pets"}`. A name that matches a default or an existing custom category, ignoring capitalization, is rejected with HTTP 409. There is no screen for this yet (HA5, Iteration 4).

An older expense with no `category` counts as `Other` in the spending totals.

---

## 3. Users

**Purpose:** Stores one person's account information.

**Document ID:** Firebase Authentication UID.

### Example Document

```json
{
  "email": "alex@example.com",
  "username": "Alex",
  "usernameLower": "alex",
  "currentHouseholdId": "house_abc123"
}
```

### Fields

| Field | Type | Description |
|---|---|---|
| `email` | string | User's email address, stored in lowercase |
| `username` | string | Display name shown to roommates |
| `usernameLower` | string | Lowercase copy of `username`, used to check that usernames are unique ignoring capitalization |
| `currentHouseholdId` | string or null | Household the person is currently using, or `null` if they have not joined one |

### Validation Rules

- Emails must be saved in lowercase.
- Usernames are required and can be at most 30 characters (after trimming spaces).
- Usernames must be unique, ignoring capitalization. A taken username returns HTTP 409.
- Preserve the capitalization entered by the user.
- The profile is saved by `POST /api/auth/profile` right after sign up. The email comes from the Firebase token, not the request.
- `currentHouseholdId` must reference a household the person belongs to, or be `null`.
- A person may appear in `memberIds` for more than one household at the same time.

---

## 4. Households

**Purpose:** Stores a group of roommates sharing expenses.

**Document ID:** Automatically generated by Firestore.

### Example Document

```json
{
  "name": "Apartment 4B",
  "adminId": "uid_alex",
  "memberIds": ["uid_alex", "uid_sam"],
  "inviteCode": "K7NQ2MHW",
  "customCategories": ["Pets"]
}
```

### Fields

| Field | Type | Description |
|---|---|---|
| `name` | string | Household name |
| `adminId` | string | UID of the Household Admin |
| `memberIds` | array | UIDs of all household members, including the admin |
| `inviteCode` | string | Unique code used to join the household |
| `lastSettlementId` | string | Set on a payment save. Concurrent payments in the same household update this document in their transactions. |
| `customCategories` | array of strings | Optional household-defined category names. A missing field is treated as an empty array. Only the Household Admin can add one (see [Categories](#categories)). |

### Validation Rules

- A household must have between **1 and 6 members**.
- The API must reject a seventh member.
- The admin must also appear in `memberIds`.
- Invite codes must be unique.
- Invite codes must contain exactly 8 characters.
- Allowed characters: `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`.
- The person who creates a household becomes its admin and its first member.
- A code typed in to join is trimmed and changed to capitals before it's checked.

---

## 5. Expenses

**Purpose:** Stores a purchase shared between household members.

**Document ID:** Automatically generated by Firestore.

### Example Document

```json
{
  "householdId": "house_abc123",
  "amountCents": 1000,
  "description": "Groceries",
  "date": "2026-11-13",
  "payerId": "uid_alex",
  "createdBy": "uid_sam",
  "category": "Groceries",
  "split": "equal",
  "shares": [
    { "userId": "uid_alex", "amountCents": 500 },
    { "userId": "uid_sam", "amountCents": 500 }
  ]
}
```

### Fields

| Field | Type | Description |
|---|---|---|
| `householdId` | string | Household document ID |
| `amountCents` | number | Total purchase amount in cents |
| `description` | string | Short description of the purchase |
| `date` | string | Purchase date (`YYYY-MM-DD`) |
| `payerId` | string | UID of the person who paid |
| `createdBy` | string | UID of the signed-in member who recorded the expense. Present on new records and may be absent on older ones. |
| `category` | string | A default category or a custom category saved on this household |
| `split` | string | `equal` or `custom` |
| `shares` | array | Individual member shares |

### Share Structure

Each object inside `shares` contains:

| Field | Type | Description |
|---|---|---|
| `userId` | string | UID of the person responsible for the share |
| `amountCents` | number | Their portion of the expense in cents |

Some older shares use `memberId` instead of `userId`. The API reads both, but new shares are always saved with `userId`.

### Request Body

`POST /api/households/:householdId/expenses` takes `amountCents`, `description`, `date`, `payerId`, `category` and `split`, plus:

| Split | What else to send | What gets saved |
|---|---|---|
| Equal | `memberIds`: the members picked for the split | `split: "equal"` and the shares the API works out |
| Custom amounts | `shares`: `[{ "userId": "...", "amountCents": 300 }]` | `split: "custom"` and those shares |
| Percent | `shares`: `[{ "userId": "...", "percent": 50 }]` | `split: "custom"` and cent shares the API works out. `percent` is not saved |

For a percent split each share gets its percent of the total, rounded down to the cent. The cents left over go one each to the shares that had a fraction, the payer first, then in the order they were sent (`backend/src/services/splitService.js`).

### Validation Rules

- `amountCents` must be greater than `0`.
- `description` is required.
- `date` must be a real calendar date in `YYYY-MM-DD`.
- `category` must be one of the household's categories.
- `payerId` must belong to the household.
- `split` must be `equal` or `custom`.
- Everyone in the split must belong to the household, and each person can only be in it once.
- Custom amounts must add up to the total `amountCents`.
- Percents must be whole numbers from `0` to `100` that add up to `100`. Don't mix `percent` and `amountCents` in one request.
- Individual shares can be `0`.
- The payer can also have a share.
- Historical expenses must remain when a member leaves the household. There is no leave route yet.

---

## 6. Settlements

**Purpose:** Records a payment from one roommate to another.

**Document ID:** For new payments the API hashes the household ID, the recording member's UID and the form's request ID together. So a retry reads the same settlement. Older records use their existing Firestore IDs.

Settle Up posts `requestId`, `expectedDirectCents`, and `expectedSuggestedCents` alongside the payment. The two expected values refer to the selected payer and receiver at load time, even for a partial payment. A stale submission returns HTTP 409 with `code: "STALE_SETTLEMENT"` and a message in `error`. A retry of a saved payment returns the original 201 response.

**Note:** Settlements are records only. The app does not transfer real money.

### Example Document

```json
{
  "householdId": "house_abc123",
  "date": "2026-11-13",
  "payerId": "uid_sam",
  "receiverId": "uid_alex",
  "amountCents": 500
}
```

### Fields

| Field | Type | Description |
|---|---|---|
| `householdId` | string | Household document ID |
| `date` | string | Payment date (`YYYY-MM-DD`) |
| `payerId` | string | UID of the person sending the payment |
| `receiverId` | string | UID of the person receiving the payment |
| `amountCents` | number | Payment amount in cents |

Settlements have no `createdBy` field. The member who recorded it is only part of the document ID.

### Validation Rules

- `amountCents` must be greater than `0`.
- `payerId` and `receiverId` must be different people.
- Both users must belong to the household.
- Only the payer or the receiver can record the payment (HTTP 403 for anyone else).
- `payerId` is the signed-in user if it's not sent.
- `date` can't be in the future. If it's not sent it is today in Toronto time.
- `requestId` is required and can be at most 128 characters.
- `expectedDirectCents` and `expectedSuggestedCents` are required and must be whole numbers of cents, 0 or more. The API returns 400 without them.
- The amount can't be more than the larger of the direct debt from the payer to the receiver or the suggested payment between them. If both are `0` there is nothing to record and the API returns HTTP 400.
- Sending a `requestId` again with a different payer, receiver or amount returns HTTP 409. A different date does too, if a date is sent.

**Example:** Sam pays Alex $5.00. The settlement stores `500` cents.

---

## 7. Budgets

**Purpose:** Stores a spending limit for one household, category, and month.

**Document ID:** Automatically generated by Firestore.

### Example Document

```json
{
  "householdId": "house_abc123",
  "category": "Groceries",
  "month": "2026-11",
  "limitCents": 30000
}
```

### Fields

| Field | Type | Description |
|---|---|---|
| `householdId` | string | Household document ID |
| `category` | string | A default category or a custom category saved on this household |
| `month` | string | Budget month (`YYYY-MM`) |
| `limitCents` | number | Spending limit in integer cents |

### Validation Rules

- `limitCents` must be `0` or greater. A limit of `0` means no budget for that category.
- `30000` represents $300.00.
- Only one budget is allowed per household, category, and month.
- The API updates the existing budget for the same household, category, and month.
- Any household member can set or change a budget, not only the admin.

### Budgets Carry Forward

A budget is saved for one month, but it keeps counting in later months. For any month the API uses the newest limit saved for that month or an earlier one (`backend/src/services/budgetService.js`). For example, a $300 Groceries budget saved for `2026-11` is still the limit in `2026-12` until someone saves a new one. Spending starts at $0 each month.

---

## Final Notes

- Always use the exact collection and field names defined in this document.
- All monetary values must use integer cents.
- All dates must follow the specified string formats.
- The API is responsible for enforcing validation rules that Firestore does not automatically enforce.
- Update this document whenever the agreed data model changes.
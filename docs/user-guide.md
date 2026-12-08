# SplitRoof user guide

SplitRoof is a web app for roommates and couples who share household costs. You make an account, join your household, add what you buy together and split it, and the app works out who owes who. You can record payments between members, set a monthly budget for each category and ask the household assistant about your money.

You can try it on the live test bed: https://splitroof.vercel.app

The pictures in this guide were taken on a local copy of the app with demo data. The household is called Maple Street House and its members are sam (the household admin), jordan, priya and taylor. Your names and numbers will be different. The numbers in the pictures also change from one section to the next, because each step adds something (an expense or a payment). Where that matters, the guide says so.

## Contents

1. [Sign up](#1-sign-up)
2. [Log in](#2-log-in)
3. [Create or join a household](#3-create-or-join-a-household)
4. [The menu](#4-the-menu)
5. [The dashboard](#5-the-dashboard)
6. [Add an expense](#6-add-an-expense)
7. [Balances](#7-balances)
8. [Who owes me](#8-who-owes-me)
9. [What do I owe](#9-what-do-i-owe)
10. [Suggested payments](#10-suggested-payments)
11. [Settle up](#11-settle-up)
12. [Settlement history](#12-settlement-history)
13. [Budgets](#13-budgets)
14. [Budget progress](#14-budget-progress)
15. [The household assistant](#15-the-household-assistant)
16. [Color and dark theme](#16-color-and-dark-theme)
17. [Log out](#17-log-out)
18. [For the household admin](#18-for-the-household-admin)
19. [Running SplitRoof yourself](#19-running-splitroof-yourself)
20. [FAQ](#20-faq)

## 1. Sign up

You only do this once. In the pictures taylor makes a new account.

1. Open https://splitroof.vercel.app. You land on the **Log in** page

   ![The Log in page](user_guide_images/01_login.jpg)

   You should see the SplitRoof name, an **Email** and a **Password** box, and a **Login** button.

2. Click **Sign up** under the Login button
3. Type a username in **Username**. This is the name your housemates see, up to 30 characters. Nobody else can have the same one (capital letters don't count, so Sam and sam are the same name)
4. Type your email in **Email**
5. Type a password in **Password**. It has to be at least 6 characters
6. Type the same password again in **Retype Password**

   ![The Create your account form filled in for taylor](user_guide_images/02_signup.jpg)

   You should see your username and email in the form. The passwords are hidden.

7. Click **Sign Up**

You should see "Sign Up successful!" and after a second the app takes you back to the Log in page. Your account is made, but you still have to log in.

If something is wrong you get a red message instead and no account is made:

- "Passwords do not match." means the two passwords are different
- "An account with this email already exists." means that email already has an account. Log in instead
- "That username is already taken" means someone else has that username. Pick another one
- "Password must be at least 6 characters." means the password is too short

## 2. Log in

1. On the **Log in** page, type your email in **Email**
2. Type your password in **Password**

   ![The Log in page filled in for taylor](user_guide_images/03_login_filled.jpg)

   You should see your email in the form and a hidden password.

3. Click **Login**

You should see "Login successful! Redirecting..." and then your dashboard opens.

If the email or password is wrong you see "Email or password is incorrect." and you stay on the Log in page. The same message shows for an email that has no account.

Every page except Log in and Sign up needs you to be logged in. If you open one without logging in, the app sends you to the Log in page.

## 3. Create or join a household

A household is the group of people you share costs with. It can have up to 6 members. You either make a new one, or join one a housemate already made with its invite code (an 8 character code like BEM2BUTU that lets people join that household).

### If you're not in a household yet

The first time you log in, the dashboard tells you that you're not in a household yet.

![The dashboard for someone who is not in a household yet](user_guide_images/04_no_household.jpg)

You should see "You are not in a household yet." and a **Create or Join a Household** button.

1. Click **Create or Join a Household**. The **Household** page opens

   ![The Household page with the Create a Household and Join with a code forms](user_guide_images/05_create_or_join.jpg)

   You should see two boxes: **Create a Household** and **Join with a code**.

### Create a new household

Do this if nobody in your home has made the household yet.

1. Type a name in **Household name**, for example Maple Street House
2. Click **Create Household**

You should see "Maple Street House has been created. You are the household admin." (with your household's name). You are now its first member and its household admin (the person who made it). The page now shows your household, see [The Household page](#the-household-page) below.

### Join a household with an invite code

Do this if a housemate already made the household. Ask them for the invite code. They can find it on their Household page.

1. Type the code in **Invite code**. Capital letters don't matter

   ![The invite code BEM2BUTU typed in the Join with a code box](user_guide_images/06_join_code.jpg)

   You should see the code in the box.

2. Click **Join household**

You should see "You joined Maple Street House." (with your household's name), and the page shows your household.

If the code is wrong you see "Invite code is not valid" and you don't join anything. If the household already has 6 members you see "This household is full".

When you join, you only get a share of expenses added after you joined. Older expenses don't change your balance (what you owe or are owed in the household). taylor joined after the other three had already added expenses, so taylor starts at $0.

### The Household page

Click **Household** in the menu any time to see this page.

![The Household page after taylor joined Maple Street House](user_guide_images/07_household_joined.jpg)

You should see:

- **Your household** and its name
- **Members**: everyone in the household. **Admin** is next to the household admin and **You** is next to you
- **Invite Code**: the code for new housemates

To share the code:

1. Click **Copy** next to the code

You should see "Code copied to clipboard!". Paste it in a message to your housemate. The code never expires, so the same code works for everyone who joins later. If Copy doesn't work in your browser you see "Could not copy. Please select the code and copy it manually."

## 4. The menu

The menu is at the top of every page after you log in. On a wide screen every item is on one row. On a phone or a narrow window (under 1280 pixels wide) you get a menu button with three lines instead. Click it to open the full menu.

The items are **Dashboard**, **Add Expense**, **Balances**, **Settle Up** (writing down a payment you made to a housemate), **Budgets**, **Household**, **Assistant** and **Log Out**. The **Color** and **Dark** switch is on the right (see [Color and dark theme](#16-color-and-dark-theme)).

**Balances**, **Settle Up** and **Budgets** have a small arrow. They open a short list of pages:

1. Click **Balances** in the menu

   ![The Balances menu open with Balances, Who Owes Me, What Do I Owe and Suggested Payments](user_guide_images/18_menu_balances.jpg)

   You should see **Balances**, **Who Owes Me**, **What Do I Owe** and **Suggested Payments**. The page you're on is highlighted. (This picture was taken later, on the Who Owes Me page.)

2. Click a page in the list to open it. Click anywhere else or press Esc to close the list

The **Settle Up** item works the same way:

![The Settle Up menu open with Settle Up and Settlement History](user_guide_images/31_menu_settle_up.png)

You should see **Settle Up** and **Settlement History**.

**Budgets** opens **Budgets** and **Budget Progress**.

## 5. The dashboard

The dashboard is the first page after you log in. Click **Dashboard** in the menu or **SplitRoof** at the top left to come back to it. The spending part only counts this month (Toronto time). Your balance counts everything since you joined.

![The dashboard for sam before the Pizza night expense](user_guide_images/08_dashboard.jpg)

You should see:

- Buttons to jump to **Add Expense**, **Balances**, **Who Owes Me**, **Household**, **Budgets** and **Assistant**
- **Household monthly spending**: the ring and the table show how much the household spent this month, and each member's share of it. In the picture it's $547.19
- **Your balance**: your balance (what you're owed, or what you owe, after everything is added up). A plus means the household owes you, a minus means you owe. sam is +$38.90 here
- **Budget status**: a card for each category with a budget this month, with the same warnings as [Budget progress](#14-budget-progress)

The member table shows each person's share, not who paid. taylor isn't in it yet, because taylor only joined and has no shares this month.

To see one member's spending by category:

1. Click a member's name in the table

You should see their categories open under their name. Click the name again to close it.

To see the whole household by category:

1. Click **By category** at the top of the table

   ![The dashboard report by category](user_guide_images/09_dashboard_by_category.png)

   You should see each category with its amount (Groceries, Utilities, Entertainment and Household here) and the same total. Click **By member** to go back.

## 6. Add an expense

An expense is something one person paid for that is shared. In the pictures sam adds a $60.00 Pizza night for all four members.

1. Click **Add Expense** in the menu

   ![The empty Add an Expense form](user_guide_images/10_add_expense_empty.jpg)

   You should see the form with today's date, you in **Who paid**, and everyone in the household switched on under **Split between**.

2. Type the amount in **Amount**, for example 60.00
3. Type what it was for in **Description**, for example Pizza night
4. Check the **Date**. It starts on today. You can pick a past date
5. Pick who paid in **Who paid**. It starts on you, change it if someone else paid
6. Pick a **Category**: Rent, Utilities, Groceries, Household, Entertainment or Other. You have to pick one

   ![The form with $60.00, Pizza night and Entertainment filled in](user_guide_images/11_add_expense_filled.jpg)

   You should see your amount, description and category in the form. **Paid** shows next to the person who paid.

7. Under **Split between**, switch off anyone who isn't sharing this expense. People who are switched off don't pay anything for it and their balance doesn't change
8. Pick how to split it under **How to split** (the three ways are below)
9. Click **Save expense**

You should see "Saved. This expense is in the household expense list." at the top of the form, and the expense at the top of **Recent Expenses**.

If something is missing you see "Fill in the highlighted fields." and the missing boxes are marked. Nothing is saved until they're filled in. A missing category is the most common one.

### Equal split

**Equal split** is picked when the form opens. Everyone you switched on pays the same.

![Equal split with all four members switched on](user_guide_images/12_add_expense_equal.jpg)

You should see "Split equally. Total $60.00." under the members. Each person pays $15.00 here.

When the amount can't be split evenly to the cent, there's an extra cent rule. The payer gets the extra cent first (if they're in the split), then the others in the order they're listed. For example, if sam pays $10.00 for sam, jordan and priya, sam's share is $3.34 and jordan and priya pay $3.33 each. If the payer isn't in the split, the first person switched on gets the extra cent. No cent is ever lost, the shares always add up to the total.

### Custom amounts

Use this when people pay different amounts.

1. Click **Custom amounts**

   ![Custom amounts with empty boxes and the error that the shares add up to $0.00](user_guide_images/13_add_expense_custom.jpg)

   You should see a box next to each member, "Assigned $0.00 of $60.00." and a red "The shares add up to $0.00, not $60.00.". **Save expense** is greyed out.

2. Type each person's amount in the box next to their name

You should see the **Assigned** line go up as you type. When the shares add up to the amount, the red message goes away and you can click **Save expense**. Leave a box empty for someone who pays $0.00.

### Percentages

Use this when people pay a part of the total, like 50% and 50%.

1. Click **Percentages**

   ![Percentages with 25% for each of the four members](user_guide_images/14_add_expense_percent.jpg)

   You should see a percent box next to each member, already filled in evenly (25% each for four people), and "Assigned 100% of 100%.".

2. Change the percents if you want. Use whole numbers

The percents have to add up to 100. If they don't you see "The percentages add up to 90%, not 100%." (with your total) and you can't save. The app works out each person's share in cents with the same extra cent rule as an equal split.

### Recent Expenses

Under the form, **Recent Expenses** lists the household's newest expenses (up to 50), newest date first. Each line has the description, the category, who paid, the date and the amount.

![Pizza night at the top of Recent Expenses after saving](user_guide_images/15_expense_saved.jpg)

You should see the expense you just saved at the top (Pizza night, Entertainment, paid by sam, $60.00).

## 7. Balances

Your balance is what you're owed or what you owe in the household, after every expense and payment is added up. A plus (green) means the household owes you money. A minus (red) means you owe. All the balances in a household add up to $0.00.

1. Click **Balances** in the menu
2. Click **Balances** in the list

![The Household Balances page after Pizza night](user_guide_images/16_balances.jpg)

You should see two boxes:

- **Member Running Balances**: everyone's balance. After Pizza night sam is +$83.90 (it was +$38.90 on the dashboard before it)
- **Who Owes Whom**: every debt between two members, like "jordan owes sam $62.10". If two people owe each other, only the difference shows

If nobody owes anything you see "All settled up. No outstanding balances between members."

## 8. Who owes me

This page only shows money owed to you, not money between other members.

1. Click **Balances** in the menu
2. Click **Who Owes Me**

![The Who Owes Me page for sam](user_guide_images/17_who_owes_me.jpg)

You should see your **Running balance** at the top, each member who owes you with their amount, and **Total owed to you** at the bottom. For sam that's jordan $62.10, taylor $15.00 and priya $6.80, $83.90 in total.

Click **Refresh** to load the newest amounts without leaving the page. If nobody owes you, you see "Nobody owes you right now."

## 9. What do I owe

This page shows your own balance, how it was worked out and who you owe. This picture is jordan's.

1. Click **Balances** in the menu
2. Click **What Do I Owe**

![The What Do I Owe page for jordan](user_guide_images/26_what_do_i_owe.jpg)

You should see:

- **Net balance**: "You owe $84.89" for jordan. It's the same number as your row on the Balances page
- **How the balance was worked out**: what you paid, minus your shares, plus payments you made, minus payments you received
- **Direct debts**: who you owe and who owes you, one person at a time. jordan owes sam $62.10 and priya $22.79
- A **Suggested Payments** button
- **Expenses** further down: every expense you have a share in or paid for, with its date, description, total and your share. The ones you paid say "Paid by you"

If you don't owe anything and nobody owes you, you see "You are settled. You owe nothing and nobody owes you."

## 10. Suggested payments

Suggested payments are the fewest payments that would settle the whole household. They can be different from the direct debts, because the app can pass money through one person instead of everyone paying everyone. This picture is sam's.

1. Click **Balances** in the menu
2. Click **Suggested Payments**

![The Suggested Payments page for sam](user_guide_images/19_suggested_payments.jpg)

You should see a table with **Payer**, **Receiver** and **Amount**. Your own payments are listed first. Here it's jordan pays sam $83.90, taylor pays priya $15.00 and jordan pays priya $0.99. Three payments settle everyone.

Next to a payment you have to make there's a **Settle Up** button that opens Settle Up already filled in. If you don't owe that person directly, you see "Settle Up is unavailable for this payment." instead. sam doesn't owe anyone, so there are no buttons in the picture.

If everyone is settled you see "Everyone is settled up. No payments are needed."

## 11. Settle up

Settle up means writing down a payment you made to a housemate, like an e-transfer or cash. No real money moves through SplitRoof, it only keeps the record. You can pay the whole amount or only part of it. In the pictures jordan is logged in and pays sam $40.00 of the $62.10 jordan owes.

1. Click **Settle Up** in the menu
2. Click **Settle Up** in the list

   ![The Settle Up form for jordan with priya picked](user_guide_images/27_settle_up_empty.jpg)

   You should see the first person you owe, in A to Z order by username, picked in **Member** (priya here), "You owe priya $22.79.", the amount filled in with the whole debt, and today's date. If the suggested payment to that person is a different amount, you also see "Suggested payment:" with it.

3. Pick the person you paid in **Member**, for example sam
4. Type what you paid in **Amount**, for example 40.00. Leave it as it is to pay the whole debt
5. Check the **Date**. It can be today or a past day, not the future

   ![The Settle Up form with sam picked and 40.00 typed in](user_guide_images/28_settle_up_filled.jpg)

   You should see "You owe sam $62.10.", "Suggested payment: $83.90." and your amount.

6. Click **Record payment**

You can also click **Pay the whole balance** instead of steps 4 and 6. It records the whole amount you owe that person in one click.

![The Payment recorded message after jordan paid sam $40.00](user_guide_images/29_payment_recorded.jpg)

You should see "Payment recorded." with two links, **View Settlement History** and **View Suggested Payments**. Under them, **direct debt** is what you still owe that person (sam $22.10 here) and **net balance** is your new balance (jordan went from -$84.89 to -$44.89). When you've paid someone everything, the direct debt says "settled".

The amount can't be more than the larger of what you owe that person and the suggested payment to them. If you try to record the same payment twice (same person, amount and date), the app asks first. Click **Pay** to record it again or **Cancel**.

Settle Up only lists people you owe. If you don't owe anyone you see "You don't owe anyone right now."

## 12. Settlement history

This page lists every payment recorded in the household, newest date first. Payments made on the same day can show in any order.

1. Click **Settle Up** in the menu
2. Click **Settlement History**

![The Settlement History page with jordan's $40.00 payment to sam](user_guide_images/30_settlement_history.jpg)

You should see **Date**, **Paid By**, **Received By** and **Amount** for each payment. Here it's 2026-12-08, jordan, sam, $40.00. Partial payments are listed too. A payment can't be undone from here.

If there are none yet you see "No settlements recorded yet."

## 13. Budgets

A budget is a monthly spending limit for one category. Anyone in the household can set or change one, not only the admin. sam is logged in again from here on.

1. Click **Budgets** in the menu
2. Click **Budgets** in the list. The **Month** box starts on this month
3. Type the limit in **Monthly limit ($)** next to a category, for example 1500.00 for Rent
4. Click **Save** next to it

![The Monthly Budgets page with Rent saved at $1500.00](user_guide_images/20_budgets_saved.jpg)

You should see "Saved" under the category and "$1500.00 / month" as its limit.

To change a limit, type the new amount and click **Save** again. To remove it, clear the box and click **Save**, then confirm. A budget keeps counting in later months until someone saves a new one. You see "(carried over)" next to a limit that came from an earlier month. Categories with no budget say "No limit set".

## 14. Budget progress

1. Click **Budgets** in the menu
2. Click **Budget Progress** (or **View Budget Progress** on the Budgets page)

![The Budget Progress page for December 2026](user_guide_images/21_budget_progress.jpg)

You should see the month and a card for each category with a bar, what was spent, the limit, what's left and the percent. This is after Pizza night, so Entertainment went from $45.00 to $105.00.

The cards warn you:

- At 90% of the budget the card turns yellow and says "Warning: you have used 97% of the Utilities budget." (with its own numbers)
- At 100% or more it turns red and says "Budget reached: you have used 210% of the Entertainment budget."

Each month starts at $0.00 spent. A category with no budget says "No budget set. Spent so far:" with what was spent. The warnings are only in the app, no email is sent.

## 15. The household assistant

You can ask the assistant about your household's money in plain English. It can only read your household's data. It never adds, changes or deletes anything.

1. Click **Assistant** in the menu

   ![The Assistant page with an empty question box](user_guide_images/22_assistant_empty.jpg)

   You should see a **Your question** box and an **Ask** button.

2. Type a question, for example Who owes me money right now?
3. Click **Ask**

![The answer to Who owes me money right now?](user_guide_images/23_assistant_answer.jpg)

You should see "Thinking..." for a moment and then the **Answer**. For sam it lists who owes him and his net balance, the same numbers as Who Owes Me.

Questions that work:

- How much do I owe?
- How much am I owed?
- What's my balance?
- How much did we spend on groceries this month?
- How much did we spend in September? (use a month name, "last month" doesn't work)
- Are we on track with our groceries budget?

If you ask it to change something, it says no and nothing changes:

![The assistant refusing to delete the Pizza night expense](user_guide_images/24_assistant_refuses.jpg)

You should see "Sorry, I can't add, change or delete anything. I can only answer questions about this household's balances, spending and budgets."

For a question about anything else it says "Sorry, I can only answer questions about this household's balances, spending and budgets." A question can be up to 500 characters. If the assistant is down you see "The assistant is not available right now. Please try again later."

## 16. Color and dark theme

The app starts in the dark theme. You can switch it on any page.

1. Click **Color** at the top right

![The dashboard in the Color theme](user_guide_images/25_color_theme.jpg)

You should see the page turn blue and teal. Click **Dark** to go back. Your choice is saved in this browser, so it stays the next time you open the app.

This picture was taken after Pizza night, so the dashboard numbers are higher than in [The dashboard](#5-the-dashboard) section: $607.19 spent, sam at +$83.90, and taylor now has a $15.00 share.

## 17. Log out

Log out when you're done, more so on a shared computer.

1. Click **Log Out** in the menu (on a phone open the menu button first, Log Out is at the bottom)

You should see the Log in page. Pressing the browser's back button doesn't bring your household back, it sends you to Log in again. Logging out only logs out this browser.

## 18. For the household admin

The household admin is the person who created the household. There is one admin per household, shown with **Admin** on the Household page.

- The admin shares the invite code like anyone else. Every member can see it and copy it
- Budgets, expenses and payments work the same for the admin and for everyone else
- Custom categories (your own categories next to the six default ones, like Pets) can only be added by the admin. There's no screen for this yet. Right now it can only be done through the API (`POST /api/households/:householdId/categories`). The screen is planned for Iteration 4 (HA5 Add a Custom Category)
- There's no way to remove a member, leave a household or change the invite code yet

## 19. Running SplitRoof yourself

This guide is for using the app. To run your own copy or deploy it:

- [backend/README.md](../backend/README.md) has how to install and run the API, its `.env` values and every API endpoint
- [frontend/README.md](../frontend/README.md) has how to install and run the app, its `.env` values and every page
- [data-model.md](data-model.md) has the database collections and the rules the API checks

## 20. FAQ

**Can I pay only part of what I owe?**
Yes. On Settle Up type the amount you paid instead of the whole debt. The rest stays owed and the payment shows in Settlement History.

**Why does the first page take a while on the test bed?**
The API runs on Render. If nobody has used it for a while, Render has to start it up again, so the first page can sit on "Loading" for a bit. After that it's fast. If a page says "Could not reach the API", wait a moment and refresh.

**How many people can be in a household?**
Up to 6. The seventh person who tries to join sees "This household is full".

**Can I be in two households?**
Your account can belong to more than one household, but the app has no screen to switch between them yet. Once you're in a household, the Household page shows that household instead of the create and join forms. So for now you use one household in the app.

**Does SplitRoof move real money?**
No. Settle Up only records a payment you already made some other way.

**Can I change or delete an expense or a payment?**
Not yet. There's no edit or delete in Release 1.0, so check the form before you click Save.

**Do I pay for things bought before I joined?**
No. Expenses saved before you joined don't include you, so they don't change your balance. You only pay a share of expenses you're switched on in.

**Why is my share on the dashboard different from what I paid?**
The dashboard shows each person's share of the spending, not who paid. What you paid is on What Do I Owe under How the balance was worked out.

**I forgot my password.**
There's no password reset in the app yet. Ask the team.

**The invite code doesn't work.**
Check you typed all 8 characters. Capital letters don't matter and spaces at the ends are ignored. If you see "This household is full" the household already has 6 members.

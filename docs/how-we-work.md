# How we work on the board and with pull requests

Hey guys, this is the step by step for one task, from finding it on the board to closing it after your pull request is merged into dev. The git commands are in boxes you can copy. If something doesn't match what you see, tell me in the group chat.

The board is here: https://github.com/users/martapolii/projects/6

The screenshots are from Iteration 2, so the tab names look a little different now (Iteration 3 instead of Iteration 2).

## The short version

1. Open the board. It opens on **Ready to start**. Take your task with the lowest **Step**, P0 first
2. Open the task and read it. Check its **Task estimate (hours)**
3. Set its **Status** to **In progress**
4. Get the newest dev and make your branch off it, named like `frontend/89-budget-progress`
5. Do the work and commit as you go
6. Push your branch and open a pull request with **base: dev**, and pick a reviewer under **Reviewers**
7. Link your task in the **Development** box of the pull request. The task moves to **In review** by itself
8. Wait for the checks to go green and for the review. Fix any comments on the same branch
9. Once it's approved I merge it into dev. The task closes by itself as long as it's linked in **Development** or the description says `Closes #N`. Then put your real hours in **Actual hours**
10. Look at the task's **Unblocks** line and tell those owners in the group chat

## Why we do it this way

- The board is how the prof and the team see who did what and how many hours it took. If your task isn't moved and closed, your work doesn't show
- A pull request that is linked to its task and reviewed by someone keeps dev working for everyone. In Iteration 1 most pull requests weren't linked to their task and several went in with no review
- dev only takes a pull request when the checks are green, so broken code doesn't land on everyone else

## The words

| Word | What it means for us |
|---|---|
| Board | our GitHub project with every task, who has it, its status and its hours |
| Task | one issue on the board, like #83. It belongs to a story |
| Story | a feature we're building, like BH2 Settle Up. Its tasks are its sub-issues |
| dev | the branch all task work goes into. Our default branch is main, but task work never goes there |
| Branch | your own copy of the code for one task |
| Commit | saving a set of changes on your branch with a short message |
| Push | sending your commits from your computer up to GitHub |
| Pull request | asking for your branch to be added to dev. It's how you hand in |
| Review | a teammate reads your pull request and approves it or asks for changes |
| Checks | the tests GitHub runs on every pull request (the API tests, a check that the API starts, and the UI tests) |
| Merge | your pull request gets added to dev. I do the merges |

## Part 1. Find your task

1. Open the board. It opens on the **Ready to start** tab (1). These are Iteration 3 tasks where nothing they need is still open, so you can start them right now
2. Find your name under Assignees. If you have more than one, take the one with the lowest **Step**, and P0 before P1 and P2 (2)

   ![The Ready to start tab with the Priority and Step columns](guide_images/01_board_ready.png)

3. To see all your own tasks, click **My Iteration 3 tasks** (1). **Needs first** (2) says which tasks have to be closed before yours can start, and **Unblocks** says which tasks are waiting on yours. **Task estimate (hours)** and **Actual hours** (3) are your hours
4. The rules for Status, Priority, Step and the dates are in the board's readme. Click the panel icon at the top right (4) to open it

   ![My Iteration 3 tasks with Needs first, Unblocks and the hours columns](guide_images/02_board_mine.png)

## Part 2. Read the task

Click the task's title to open it. This is what each part means, using #83 as the example:

![A task page with its parts marked](guide_images/03_task_page.png)

1. **What to do** (1) is the list of things to build. You can tick each box as you finish it
2. The lines under it (2):
   - **Done when** is the test that says you're finished
   - **Needs first** is what has to be closed before you start. "nothing, you can start now" means go
   - **Unblocks** is who is waiting on you. You'll need it at the end
   - **When** is the step and the internal deadline
3. The green **Todo** badge (3) at the top is GitHub's own. It is not the board status, so ignore it
4. The board status is in the **Projects** box on the right (4). You can change it here or on the board
5. The **Development** box (5) is where your pull request shows up once you link it

If a detail isn't in the task or the story, ask me before you guess.

## Part 3. Start the task

1. Check the estimate. Every task already has a first estimate in **Task estimate (hours)**. If it looks off, click the cell on your task's row in **My Iteration 3 tasks** and change it before you start
2. Click your task's **Status** cell (1) and pick **In progress** (2). Now everyone can see you're on it

   ![The Status menu with In progress](guide_images/04_status_menu.png)

3. Open a terminal in your splitroof folder and check you have nothing unfinished:

   ```
   git status
   ```

   It should say `nothing to commit, working tree clean`. If it lists files, commit them on their own branch first

4. Go to dev and get the newest code:

   ```
   git checkout dev
   git pull
   ```

5. Make your branch off dev. The name is the area, a slash, the task number and a few words, like `backend/84-settlement-api` or `frontend/89-budget-progress`. Small letters and dashes, no spaces:

   ```
   git checkout -b frontend/89-budget-progress
   ```

6. Check where you are:

   ```
   git status
   ```

   The first line should say `On branch` and your branch name. Everything you change now goes on your branch, not on dev

## Part 4. Work and commit

1. Do the task's **What to do** list
2. When a piece works, look at what changed:

   ```
   git status
   ```

   It should only list files for your task. If something else is in there, ask in the chat before you commit

3. Save it with a short message that says what you did:

   ```
   git add .
   git commit -m "Add budget progress page"
   ```

4. Commit every few steps, not only at the end
5. Before you hand in, run the tests for the part you changed, the same ones the checks run:

   ```
   cd backend
   npm test
   ```

   or for the front end:

   ```
   cd frontend
   npm test -- --watchAll=false
   ```

Never commit passwords, API keys or Firebase keys. Ask Mohammed A for the Firebase keys and keep them out of Git and the chat.

## Part 5. Hand it in with a pull request

1. Send your branch to GitHub. The first time for a branch:

   ```
   git push -u origin frontend/89-budget-progress
   ```

   After that, on the same branch, it's only `git push`

2. Go to the repo on GitHub (https://github.com/martapolii/splitroof). Click **Compare & pull request** on the bar about your branch, or go to the **Pull requests** tab, click **New pull request** and pick your branch next to compare. You get this form:

   ![The Open a pull request form](guide_images/05_pull_request_form.png)

3. Check the **base** (1) says **dev**. Our default branch is main, so GitHub often starts with **base: main**. If it says main, click it and pick dev
4. Change the title (2) so it says what you did. GitHub fills it in from the branch name
5. In the description (3) write what changed and how you tested it, a few lines each. Picture 6 below has a good example
6. Click the gear next to **Reviewers** (4) and pick a teammate to review it
7. Click **Create pull request** (5)
8. On the pull request page, click the gear next to **Development** on the right and pick your task. That's the link between the pull request and the task
9. The board moves your task to **In review** by itself once it's linked, so everyone can see it's waiting for a review. If it hasn't moved after a minute, set the **Status** yourself
10. Wait for the checks and the review. Here is a pull request that went in the right way:

    ![A merged pull request into dev with its review and task](guide_images/06_merged_pull_request.png)

    It says **Merged** (1) and went into dev from its own branch (2). The description (3) says what changed and how it was tested. **Checks** (4) shows the tests GitHub ran. The reviewer's green tick (5) means approved. The task is linked under **Development** (6)

11. If the reviewer asks for changes, fix them on the same branch, then:

    ```
    git add .
    git commit -m "Fix the warning colour"
    git push
    ```

    The fix goes onto the same pull request by itself. Don't open a new one. Reply on the pull request that it's fixed

I do the merges. Once a teammate has approved it and the checks are green, I merge it into dev, so don't click the Merge button yourself.

## Part 6. After the merge

When I merge your pull request into dev, your task closes by itself and moves to **Done** on the board. That only works if the task is linked in the **Development** box or the description says `Closes #N` (with your task number). "Part of #N" won't close it.

1. In **My Iteration 3 tasks** click the **Actual hours** cell on your task's row and type your real hours
2. If your actual hours are more than 30 minutes off the estimate, open the task, write why in the comment box (1) and click **Comment**
3. If the task is still open after the merge, it wasn't linked. Click **Close issue** (2) and it moves to **Done** on the board by itself

   ![The comment box and the Close issue button at the bottom of a task](guide_images/07_close_issue.png)

4. Look at the task's **Unblocks** line. Those tasks may be ready now, so tell their owners in the group chat

## If something goes wrong

- **The pull request says base: main.** Click **Edit** next to the title on the pull request page and change the base to dev. If you can't, close it and open a new one into dev
- **You forgot to link the task.** Open the pull request, click the gear next to **Development** and pick your task
- **The checks are red.** Click **Checks** on the pull request to see which part failed. Fix it on the same branch and push again
- **Your task is Waiting.** Look at its **Needs first**. Once everything there is closed you can start, even if the board hasn't moved it to Ready yet
- **You're stuck on something that isn't another task** (a question, an account, a bug). Set the **Status** to **Blocked** and write in a comment what you're stuck on, then tell me in the chat

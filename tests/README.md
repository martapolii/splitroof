# Tests

The automated tests don't live in this folder. They sit next to the code they test:

| Where | What | How to run |
|---|---|---|
| `backend/tests/` | API and service tests with Jest and Supertest (29 test files). Firebase and the assistant's model are faked, so no keys are needed | `cd backend` then `npm test` |
| `frontend/src/**/*.test.jsx` | Page and component tests with Jest and React Testing Library (20 test files) | `cd frontend` then `npm test -- --watchAll=false` |

CI runs both on every push and pull request to main and dev (`.github/workflows/ci.yml`), plus a check that the API starts.

The five unit-tested methods we show in the Release 1.0 demo are listed in the main [README](../README.md#five-unit-tested-methods).

Acceptance tests are in each story issue on the [project board](https://github.com/users/martapolii/projects/6). QA ticks each one when it passes on the test bed (https://splitroof.vercel.app).

## Who does what

- Mohammad Baig: QA, acceptance tests and release evidence
- Brianna Dionisio: front end and QA
- Every developer writes the tests for the code they build

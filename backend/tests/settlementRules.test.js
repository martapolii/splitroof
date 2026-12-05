const request = require("supertest");

const mockVerifyIdToken = jest.fn();

jest.mock("firebase-admin/auth", () => ({
  getAuth: () => ({ verifyIdToken: (...args) => mockVerifyIdToken(...args) }),
}));

// A small fake Firestore so these tests run without Firebase keys.
// Documents live in a plain object keyed "collection/id", for example "settlements/gen_1".
jest.mock("../src/config/firebase", () => {
  const docs = {};
  let sequence = 1;
  return {
    docs,
    collection(name) {
      return {
        doc(id) {
          const docId = id || `gen_${sequence++}`;
          const key = `${name}/${docId}`;
          return {
            id: docId,
            async get() {
              const data = docs[key];
              return { exists: data !== undefined, id: docId, data: () => data };
            },
            async set(data) {
              docs[key] = { ...data };
            },
          };
        },
        where(field, _op, value) {
          return {
            async get() {
              const found = Object.entries(docs)
                .filter(([key, data]) => key.startsWith(`${name}/`) && data[field] === value)
                .map(([key, data]) => ({ id: key.slice(name.length + 1), data: () => data }));
              return { empty: found.length === 0, docs: found };
            },
          };
        },
      };
    },
  };
});

const app = require("../src/app");
const db = require("../src/config/firebase");

// Amounts are in cents ($50 = 5000). By default alex paid $100 and split it with sam,
// so sam owes alex $50.
const alexPaid100 = {
  householdId: "houseA",
  amountCents: 10000,
  payerId: "alex",
  shares: [
    { userId: "alex", amountCents: 5000 },
    { userId: "sam", amountCents: 5000 },
  ],
};

// One household with three members (alex, sam and pat) and the expenses you pass in.
function seed(expenses = [alexPaid100]) {
  Object.keys(db.docs).forEach((key) => delete db.docs[key]);
  db.docs["households/houseA"] = {
    name: "Apartment A",
    adminId: "alex",
    memberIds: ["alex", "sam", "pat"],
    inviteCode: "AAAAAAAA",
  };
  db.docs["users/alex"] = { username: "Alex" };
  db.docs["users/sam"] = { username: "Sam" };
  db.docs["users/pat"] = { username: "Pat" };
  expenses.forEach((expense, index) => {
    db.docs[`expenses/e${index}`] = expense;
  });
}

function authenticate() {
  mockVerifyIdToken.mockImplementation(async (token) => {
    const users = { "alex-token": "alex", "sam-token": "sam", "pat-token": "pat" };
    if (users[token]) return { uid: users[token] };
    const err = new Error("Decoding Firebase ID token failed");
    err.code = "auth/argument-error";
    throw err;
  });
}

function postAs(token, body) {
  return request(app)
    .post("/api/households/houseA/settlements")
    .set("Authorization", `Bearer ${token}`)
    .send(body);
}

function savedPayments() {
  return Object.keys(db.docs).filter((key) => key.startsWith("settlements/"));
}

// Today in Toronto time, like the route, and a day before or after it.
function torontoToday() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const part = (type) => parts.find((p) => p.type === type).value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function daysFromToday(days) {
  const [year, month, day] = torontoToday().split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

// BH2 (#207): the rules for recording a payment.
describe("POST /settlements rules (BH2, #207)", () => {
  beforeEach(() => {
    seed();
    authenticate();
  });

  // BH2 test 3 in #61: the payer and the receiver can record it, a third member can't.
  describe("who can record a payment", () => {
    it("lets the payer record it", async () => {
      const res = await postAs("sam-token", { payerId: "sam", receiverId: "alex", amountCents: 2000 });

      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ payerId: "sam", receiverId: "alex", amountCents: 2000 });
    });

    it("lets the receiver record it, with the payer named in the request", async () => {
      const res = await postAs("alex-token", { payerId: "sam", receiverId: "alex", amountCents: 2000 });

      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ payerId: "sam", receiverId: "alex", amountCents: 2000 });
      expect(db.docs[`settlements/${res.body.id}`].payerId).toBe("sam");
    });

    it("does not let a third member record it", async () => {
      const res = await postAs("pat-token", { payerId: "sam", receiverId: "alex", amountCents: 2000 });

      expect(res.status).toBe(403);
      expect(res.body.error).toBe("Only the payer or the receiver can record this payment");
      expect(savedPayments()).toEqual([]);
    });

    it("uses the signed-in member as the payer when no payer is sent", async () => {
      const res = await postAs("sam-token", { receiverId: "alex", amountCents: 2000 });

      expect(res.status).toBe(201);
      expect(res.body.payerId).toBe("sam");
    });
  });

  describe("who the payment is between", () => {
    it("refuses a payer who is not in the household", async () => {
      const res = await postAs("alex-token", { payerId: "zed", receiverId: "alex", amountCents: 500 });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe("The payer must be a member of this household");
      expect(savedPayments()).toEqual([]);
    });

    it("refuses a receiver who is not in the household", async () => {
      const res = await postAs("sam-token", { receiverId: "zed", amountCents: 500 });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe("The receiver must be a member of this household");
      expect(savedPayments()).toEqual([]);
    });

    it("refuses a payment to yourself", async () => {
      const res = await postAs("sam-token", { payerId: "sam", receiverId: "sam", amountCents: 500 });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe("You cannot pay yourself");
      expect(savedPayments()).toEqual([]);
    });
  });

  describe("the amount and the date", () => {
    it.each([
      ["0 cents", 0],
      ["a negative amount", -500],
      ["part of a cent", 10.5],
      ["dollars as text", "20"],
      ["no amount", undefined],
    ])("refuses %s", async (_name, amountCents) => {
      const res = await postAs("sam-token", { receiverId: "alex", amountCents });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe("Amount must be a whole number of cents greater than zero");
      expect(savedPayments()).toEqual([]);
    });

    it("accepts the smallest payment, 1 cent", async () => {
      const res = await postAs("sam-token", { receiverId: "alex", amountCents: 1 });

      expect(res.status).toBe(201);
    });

    it.each([
      ["a date that does not exist", "2026-02-31"],
      ["a date in the wrong format", "30/11/2026"],
    ])("refuses %s", async (_name, date) => {
      const res = await postAs("sam-token", { receiverId: "alex", amountCents: 500, date });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe("Date must be YYYY-MM-DD");
      expect(savedPayments()).toEqual([]);
    });

    it("refuses a date in the future", async () => {
      const res = await postAs("sam-token", {
        receiverId: "alex",
        amountCents: 500,
        date: daysFromToday(2),
      });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe("The date cannot be in the future");
      expect(savedPayments()).toEqual([]);
    });

    it("accepts today and an earlier day", async () => {
      const today = await postAs("sam-token", { receiverId: "alex", amountCents: 500, date: torontoToday() });
      const earlier = await postAs("sam-token", { receiverId: "alex", amountCents: 500, date: daysFromToday(-3) });

      expect(today.status).toBe(201);
      expect(earlier.status).toBe(201);
    });
  });

  describe("the most a payment can be", () => {
    it("accepts the whole $50 debt and refuses 1 cent more", async () => {
      const tooMuch = await postAs("sam-token", { receiverId: "alex", amountCents: 5001 });

      expect(tooMuch.status).toBe(400);
      expect(tooMuch.body.error).toContain("$50.00");
      expect(savedPayments()).toEqual([]);

      const exact = await postAs("sam-token", { receiverId: "alex", amountCents: 5000 });
      expect(exact.status).toBe(201);
    });

    it("counts payments already recorded, so $20 paid leaves $30", async () => {
      expect((await postAs("sam-token", { receiverId: "alex", amountCents: 2000 })).status).toBe(201);

      const tooMuch = await postAs("sam-token", { receiverId: "alex", amountCents: 3001 });
      expect(tooMuch.status).toBe(400);
      expect(tooMuch.body.error).toContain("$30.00");

      expect((await postAs("sam-token", { receiverId: "alex", amountCents: 3000 })).status).toBe(201);
    });

    it("refuses a payment when nothing is owed to that member", async () => {
      // sam owes alex, so alex has nothing to pay sam, and sam owes pat nothing
      const backwards = await postAs("alex-token", { receiverId: "sam", amountCents: 500 });
      const stranger = await postAs("sam-token", { receiverId: "pat", amountCents: 500 });

      expect(backwards.status).toBe(400);
      expect(stranger.status).toBe(400);
      expect(backwards.body.error).toContain("Nothing is owed");
      expect(savedPayments()).toEqual([]);
    });

    it("refuses a debt that is already fully paid", async () => {
      db.docs["settlements/done"] = {
        householdId: "houseA",
        date: "2026-11-30",
        payerId: "sam",
        receiverId: "alex",
        amountCents: 5000,
      };

      const res = await postAs("sam-token", { receiverId: "alex", amountCents: 1 });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain("Nothing is owed");
    });

    // OC2 test 4 in #200: the suggested payment is larger than the direct debt.
    // pat paid $100 split with sam, sam paid $100 split with alex, and pat paid $20
    // split with alex. alex owes pat $10 directly, but alex owes sam $50 and sam owes
    // pat $50, so the suggestion is for alex to pay pat $60 and settle everything.
    it("allows the suggested payment when it is larger than the direct debt", async () => {
      seed([
        {
          householdId: "houseA",
          amountCents: 10000,
          payerId: "pat",
          shares: [{ userId: "sam", amountCents: 5000 }, { userId: "pat", amountCents: 5000 }],
        },
        {
          householdId: "houseA",
          amountCents: 10000,
          payerId: "sam",
          shares: [{ userId: "alex", amountCents: 5000 }, { userId: "sam", amountCents: 5000 }],
        },
        {
          householdId: "houseA",
          amountCents: 2000,
          payerId: "pat",
          shares: [{ userId: "alex", amountCents: 1000 }, { userId: "pat", amountCents: 1000 }],
        },
      ]);

      const tooMuch = await postAs("alex-token", { receiverId: "pat", amountCents: 6001 });
      expect(tooMuch.status).toBe(400);
      expect(tooMuch.body.error).toContain("$60.00");

      const suggested = await postAs("alex-token", { receiverId: "pat", amountCents: 6000 });
      expect(suggested.status).toBe(201);
      expect(suggested.body).toMatchObject({ payerId: "alex", receiverId: "pat", amountCents: 6000 });
    });

    it("works the cap out on the server and ignores a limit sent in the request", async () => {
      const res = await postAs("sam-token", {
        receiverId: "alex",
        amountCents: 9000,
        maxCents: 9000,
        suggestedCents: 9000,
      });

      expect(res.status).toBe(400);
      expect(savedPayments()).toEqual([]);
    });
  });
});

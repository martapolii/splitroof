// Warning at 90%, over at 100%. Whole-number math, so $179.99 of $200 does not warn early.
export function budgetStatus(spentCents, limitCents) {
  if (spentCents >= limitCents) return "over";
  if (spentCents * 100 >= limitCents * 90) return "warning";
  return "ok";
}

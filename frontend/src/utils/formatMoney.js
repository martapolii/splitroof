// #214: Share the Recent Expenses money format
export function formatMoney(cents) {
  return `$${(Number(cents) / 100).toFixed(2)}`;
}
/** 4500000 → "4.500.000 ₫" */
export const formatVnd = (amount: number) =>
  `${amount < 0 ? "-" : ""}${Math.abs(amount).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".")} ₫`;

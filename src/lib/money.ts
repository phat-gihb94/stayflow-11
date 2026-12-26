/** 4500000 → "4.500.000 ₫" */
export const formatVnd = (amount: number) =>
  `${amount < 0 ? "-" : ""}${Math.abs(amount).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".")} ₫`;
/** 4500000 → "4.500.000", dùng cho ô nhập. */
export const formatAmount = (amount: number) => formatVnd(amount).slice(0, -2);
/** 1350.5 → "1350,5", dùng cho chỉ số đồng hồ. */
export const formatReading = (value: number) => String(value).replace(".", ",");

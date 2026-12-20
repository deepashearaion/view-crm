import type { OverallDiscount, QuoteLine, QuoteTotals } from './types';

const round2 = (value: number) => Math.round(value * 100) / 100;

/** No overall discount: what quotes saved before it existed have. */
export const NO_OVERALL_DISCOUNT: OverallDiscount = { type: 'amount', value: 0 };

/**
 * Above this share of the gross amount (line and overall discounts together), the owner has to
 * approve the discount.
 */
export const DISCOUNT_APPROVAL_LIMIT_PERCENT = 7;

/** One line's amount after its own discount, before GST and the overall discount. */
export function lineTaxable(line: QuoteLine): number {
  return round2(line.quantity * line.unitPrice * (1 - line.discountPercent / 100));
}

/** The overall discount in rupees, on an amount already net of line discounts. Never more than it. */
export function overallDiscountAmount(subtotal: number, discount: OverallDiscount): number {
  const value = Number.isFinite(discount.value) ? Math.max(0, discount.value) : 0;
  const amount = discount.type === 'percent' ? (subtotal * Math.min(value, 100)) / 100 : value;
  return round2(Math.min(Math.max(0, subtotal), amount));
}

/**
 * Totals with GST. The overall discount comes off after the line discounts and before GST,
 * spread over the lines in proportion to their amounts, so each line's GST rate still applies.
 */
export function quoteTotals(
  lines: readonly QuoteLine[],
  overall: OverallDiscount = NO_OVERALL_DISCOUNT,
): QuoteTotals {
  let gross = 0;
  let subtotal = 0;
  for (const line of lines) {
    gross += line.quantity * line.unitPrice;
    subtotal += lineTaxable(line);
  }
  const overallDiscount = overallDiscountAmount(subtotal, overall);
  const factor = subtotal > 0 ? (subtotal - overallDiscount) / subtotal : 1;
  let tax = 0;
  for (const line of lines) tax += (lineTaxable(line) * factor * line.taxPercent) / 100;
  const taxable = subtotal - overallDiscount;
  const discount = gross - taxable;
  return {
    gross: round2(gross),
    discount: round2(discount),
    overallDiscount,
    discountPercent: gross > 0 ? round2((discount / gross) * 100) : 0,
    taxable: round2(taxable),
    tax: round2(tax),
    total: round2(taxable + tax),
  };
}

/** True when the discounts go past what a salesperson may give without the owner. */
export function needsOwnerApproval(totals: QuoteTotals): boolean {
  return totals.discountPercent > DISCOUNT_APPROVAL_LIMIT_PERCENT;
}

/**
 * The lines with the overall discount folded into each line's discount percent, for documents
 * that only know line discounts (the invoice).
 */
export function linesWithOverallDiscount(
  lines: readonly QuoteLine[],
  overall: OverallDiscount,
): QuoteLine[] {
  const subtotal = lines.reduce((sum, line) => sum + lineTaxable(line), 0);
  const amount = overallDiscountAmount(subtotal, overall);
  if (amount <= 0 || subtotal <= 0) return [...lines];
  const factor = (subtotal - amount) / subtotal;
  return lines.map((line) => ({
    ...line,
    // Unrounded, so the invoice comes to the quote's total.
    discountPercent: 100 - (100 - line.discountPercent) * factor,
  }));
}

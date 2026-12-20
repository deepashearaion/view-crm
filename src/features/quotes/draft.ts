import type { Product } from '@/features/products';

import type { OverallDiscount, OverallDiscountType, QuoteLine } from './types';

/** A quote line being edited: numbers kept as typed. */
export interface DraftLine {
  key: number;
  productId: string | null;
  description: string;
  quantity: string;
  unitPrice: string;
  discountPercent: string;
  taxPercent: string;
}

/** The overall discount being edited. */
export interface DraftDiscount {
  type: OverallDiscountType;
  value: string;
}

const toNumber = (value: string) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};

export const toLine = (line: DraftLine): QuoteLine => ({
  productId: line.productId,
  description: line.description.trim(),
  quantity: toNumber(line.quantity),
  unitPrice: toNumber(line.unitPrice),
  discountPercent: toNumber(line.discountPercent),
  taxPercent: toNumber(line.taxPercent),
});

let nextKey = 1;

export const fromLine = (line: QuoteLine): DraftLine => ({
  key: nextKey++,
  productId: line.productId,
  description: line.description,
  quantity: String(line.quantity),
  unitPrice: String(line.unitPrice),
  discountPercent: String(line.discountPercent),
  taxPercent: String(line.taxPercent),
});

export const emptyLine = (): DraftLine => ({
  key: nextKey++,
  productId: null,
  description: '',
  quantity: '1',
  unitPrice: '',
  discountPercent: '0',
  taxPercent: '18',
});

export const productLine = (product: Product): DraftLine => ({
  key: nextKey++,
  productId: product.id,
  description: product.name,
  quantity: '1',
  unitPrice: String(product.sellingPrice),
  discountPercent: '0',
  taxPercent: String(product.taxPercent),
});

export const toDraftDiscount = (discount: OverallDiscount): DraftDiscount => ({
  type: discount.type,
  value: discount.value ? String(discount.value) : '',
});

export const toDiscount = (draft: DraftDiscount): OverallDiscount => ({
  type: draft.type,
  value: Math.max(0, toNumber(draft.value)),
});

/** Lines that were filled in; blank rows are dropped on save. */
export const filledLines = (lines: readonly QuoteLine[]) =>
  lines.filter((line) => line.description || line.unitPrice > 0);

/**
 * Checks lines before saving. Returns what to fix, or '' when they are fine. `required` asks for
 * at least one line.
 */
export function lineProblem(lines: readonly QuoteLine[], required: boolean): string {
  const filled = filledLines(lines);
  if (filled.some((line) => !line.description))
    return 'Every line needs a product or service name.';
  if (filled.some((line) => line.quantity <= 0 || line.unitPrice < 0))
    return 'Quantities must be above zero and prices can’t be negative.';
  if (filled.some((line) => line.discountPercent < 0 || line.discountPercent > 100))
    return 'Line discounts must be between 0 and 100%.';
  if (required && filled.length === 0) return 'Add at least one product or service.';
  return '';
}

/** Checks the overall discount. Returns what to fix, or ''. */
export function discountProblem(draft: DraftDiscount): string {
  const value = draft.value.trim();
  if (value === '') return '';
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) return 'The overall discount can’t be negative.';
  if (draft.type === 'percent' && number > 100) return 'A percent discount can be at most 100%.';
  return '';
}

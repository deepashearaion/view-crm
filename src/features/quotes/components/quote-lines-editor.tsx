import { Plus, ShieldAlert, Trash2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { CataloguePicker } from '@/features/onboarding';
import type { Product } from '@/features/products';
import { formatCurrency } from '@/lib/format';
import { cn } from '@/lib/utils';

import { DISCOUNT_APPROVAL_LIMIT_PERCENT, lineTaxable, needsOwnerApproval } from '../totals';
import {
  discountProblem,
  emptyLine,
  productLine,
  toLine,
  type DraftDiscount,
  type DraftLine,
} from '../draft';
import type { QuoteTotals } from '../types';

const GRID = 'md:grid-cols-[1fr_4.5rem_6.5rem_4.5rem_4.5rem_6.5rem_2.25rem]';

/** The quote's products and services, editable, with a catalogue picker. */
export function QuoteLinesEditor({
  lines,
  onChange,
  disabled = false,
}: {
  lines: DraftLine[];
  onChange: (lines: DraftLine[]) => void;
  disabled?: boolean;
}) {
  const setLine = (key: number, patch: Partial<DraftLine>) => {
    onChange(lines.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  };
  const addProduct = (product: Product) => {
    onChange([
      ...lines.filter((line) => line.description.trim() || line.unitPrice.trim()),
      productLine(product),
    ]);
  };
  const numberProps = {
    type: 'number',
    min: 0,
    step: 'any',
    inputMode: 'decimal',
    disabled,
  } as const;

  return (
    <div className="space-y-3">
      {lines.length === 0 && (
        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          No lines yet. Add from your catalogue or type one in.
        </p>
      )}
      {lines.length > 0 && (
        <div
          className={cn(
            'hidden gap-2 px-1 text-xs font-medium text-muted-foreground md:grid',
            GRID,
          )}
        >
          <span>Product or service</span>
          <span>Qty</span>
          <span>Price</span>
          <span>Disc %</span>
          <span>GST %</span>
          <span className="text-right">Amount</span>
          <span className="sr-only">Remove</span>
        </div>
      )}
      {lines.map((line, index) => {
        const n = String(index + 1);
        return (
          <div
            key={line.key}
            className={cn(
              'grid grid-cols-2 gap-2 rounded-lg border p-2 md:items-center md:border-none md:p-0',
              GRID,
            )}
          >
            <Input
              aria-label={`Line ${n} product or service`}
              className="col-span-2 md:col-span-1"
              value={line.description}
              placeholder="Product or service"
              disabled={disabled}
              onChange={(event) => {
                setLine(line.key, { description: event.target.value, productId: null });
              }}
            />
            <Input
              aria-label={`Line ${n} quantity`}
              {...numberProps}
              value={line.quantity}
              onChange={(event) => {
                setLine(line.key, { quantity: event.target.value });
              }}
            />
            <Input
              aria-label={`Line ${n} unit price`}
              {...numberProps}
              value={line.unitPrice}
              placeholder="0"
              onChange={(event) => {
                setLine(line.key, { unitPrice: event.target.value });
              }}
            />
            <Input
              aria-label={`Line ${n} discount percent`}
              {...numberProps}
              max={100}
              value={line.discountPercent}
              onChange={(event) => {
                setLine(line.key, { discountPercent: event.target.value });
              }}
            />
            <Input
              aria-label={`Line ${n} GST percent`}
              {...numberProps}
              max={100}
              value={line.taxPercent}
              onChange={(event) => {
                setLine(line.key, { taxPercent: event.target.value });
              }}
            />
            <span className="self-center text-right font-medium tabular-nums">
              {formatCurrency(lineTaxable(toLine(line)))}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Remove line ${n}`}
              disabled={disabled}
              onClick={() => {
                onChange(lines.filter((item) => item.key !== line.key));
              }}
            >
              <Trash2 aria-hidden />
            </Button>
          </div>
        );
      })}
      {!disabled && (
        <div className="flex flex-wrap justify-end gap-2">
          <CataloguePicker onPick={addProduct} />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              onChange([...lines, emptyLine()]);
            }}
          >
            <Plus aria-hidden />
            Add line
          </Button>
        </div>
      )}
    </div>
  );
}

/** Overall discount on the whole quote, as rupees or a percent. */
export function OverallDiscountField({
  id,
  value,
  onChange,
  disabled = false,
}: {
  id: string;
  value: DraftDiscount;
  onChange: (value: DraftDiscount) => void;
  disabled?: boolean;
}) {
  const problem = discountProblem(value);
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>Overall discount</Label>
      <div className="flex gap-2">
        <div
          role="radiogroup"
          aria-label="Discount in"
          className="inline-flex shrink-0 rounded-md border p-0.5"
        >
          {(
            [
              ['amount', '₹'],
              ['percent', '%'],
            ] as const
          ).map(([type, label]) => (
            <button
              key={type}
              type="button"
              role="radio"
              aria-checked={value.type === type}
              aria-label={type === 'amount' ? 'Rupees' : 'Percent'}
              disabled={disabled}
              className={cn(
                'h-7 min-w-8 rounded px-2 text-sm font-medium transition-colors',
                value.type === type
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:bg-muted',
              )}
              onClick={() => {
                onChange({ ...value, type });
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <Input
          id={id}
          type="number"
          min={0}
          max={value.type === 'percent' ? 100 : undefined}
          step="any"
          inputMode="decimal"
          placeholder="0"
          className="w-36"
          disabled={disabled}
          aria-invalid={problem !== ''}
          value={value.value}
          onChange={(event) => {
            onChange({ ...value, value: event.target.value });
          }}
        />
      </div>
      {problem ? (
        <p className="text-xs text-destructive">{problem}</p>
      ) : (
        <p className="text-xs text-muted-foreground">Comes off after line discounts, before GST.</p>
      )}
    </div>
  );
}

/** Shown when the discounts need the owner's approval. */
export function OwnerApprovalWarning({ totals }: { totals: QuoteTotals }) {
  if (!needsOwnerApproval(totals)) return null;
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-lg border border-lead-warm/40 bg-lead-warm-muted px-3 py-2 text-sm"
    >
      <ShieldAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      <p>
        <span className="font-medium">Owner approval needed.</span> The discount is{' '}
        {totals.discountPercent.toFixed(1)}% of the price, above the{' '}
        {DISCOUNT_APPROVAL_LIMIT_PERCENT}% limit.
      </p>
    </div>
  );
}

/** Subtotal, discounts, GST and total. */
export function QuoteTotalsSummary({ totals }: { totals: QuoteTotals }) {
  const lineDiscount = Math.round((totals.discount - totals.overallDiscount) * 100) / 100;
  const row = (label: string, value: number, strong = false) => (
    <div className={cn('flex justify-between gap-4', strong && 'text-base font-semibold')}>
      <span className={strong ? undefined : 'text-muted-foreground'}>{label}</span>
      <span className="tabular-nums">{formatCurrency(value)}</span>
    </div>
  );
  return (
    <div className="space-y-2 text-sm">
      {row('Subtotal', totals.gross)}
      {lineDiscount > 0 && row('Line discounts', -lineDiscount)}
      {totals.overallDiscount > 0 && row('Overall discount', -totals.overallDiscount)}
      {row('Taxable', totals.taxable)}
      {row('GST', totals.tax)}
      <div className="border-t pt-2">{row('Total', totals.total, true)}</div>
      <OwnerApprovalWarning totals={totals} />
    </div>
  );
}

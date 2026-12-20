import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';

import { FormInput } from '@/components/form/form-input';
import { FormTextarea } from '@/components/form/form-textarea';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { formatPaise, rupeesToPaise, toIstDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import { errorMessage } from '@/services';

import { rupeesInput } from '../api/form-mapping';
import { PAYMENT_METHODS } from '../constants';
import { useRecordPayment } from '../hooks/use-payments';
import { recordPaymentSchema } from '../schemas';
import type { Invoice, RecordPaymentFormOutput, RecordPaymentFormValues } from '../types';

const FORM_ID = 'record-payment-form';

interface RecordPaymentDialogProps {
  /** The issued invoice being paid; null closes the dialog. */
  invoice: Invoice | null;
  /** Still owed on it, in paise: the default amount and the most that can be recorded. */
  balancePaise: number;
  onOpenChange: (open: boolean) => void;
}

const defaults = (balancePaise: number): RecordPaymentFormValues => ({
  amount: balancePaise > 0 ? rupeesInput(balancePaise) : '',
  method: 'upi',
  reference: '',
  paidOn: toIstDate(new Date()),
  note: '',
});

/**
 * Records money received against an invoice: how much, how (cash, UPI, …), the reference and
 * the date. The full balance settles it (Paid); less leaves the rest in Money → To collect.
 */
export function RecordPaymentDialog({
  invoice,
  balancePaise,
  onOpenChange,
}: RecordPaymentDialogProps) {
  const record = useRecordPayment();
  const form = useForm<RecordPaymentFormValues, unknown, RecordPaymentFormOutput>({
    resolver: zodResolver(recordPaymentSchema),
    defaultValues: defaults(balancePaise),
  });
  const [method, amount] = useWatch({ control: form.control, name: ['method', 'amount'] });
  const methodInfo = PAYMENT_METHODS.find((entry) => entry.value === method);

  useEffect(() => {
    if (invoice) form.reset(defaults(balancePaise));
    // Reset only when the dialog opens for an invoice, not when the balance refetches.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invoice, form]);

  const amountPaise = /^\d+(\.\d{1,2})?$/.test(amount.trim()) ? rupeesToPaise(Number(amount)) : 0;
  const leftPaise = Math.max(0, balancePaise - amountPaise);

  const onSubmit = form.handleSubmit((values) => {
    if (!invoice) return;
    const paise = rupeesToPaise(Number(values.amount));
    if (paise > balancePaise) {
      form.setError('amount', {
        message: `Only ${formatPaise(balancePaise)} is left to collect on this invoice.`,
      });
      return;
    }
    if (values.paidOn > toIstDate(new Date())) {
      form.setError('paidOn', { message: 'The date can’t be in the future.' });
      return;
    }
    record.mutate(
      {
        invoice_id: Number(invoice.id),
        amount_paise: paise,
        method: values.method,
        reference: values.method === 'cash' ? '' : values.reference,
        paid_on: values.paidOn,
        note: values.note,
      },
      {
        onSuccess: () => {
          toast.success(
            paise >= balancePaise
              ? `${invoice.number ?? 'Invoice'} marked as paid.`
              : `${formatPaise(paise)} recorded. ${formatPaise(balancePaise - paise)} still to collect.`,
          );
          onOpenChange(false);
        },
        onError: (error) => {
          toast.error(errorMessage(error, 'Couldn’t record the payment.'));
        },
      },
    );
  });

  const pending = record.isPending;

  return (
    <Dialog
      open={invoice !== null}
      onOpenChange={(open) => {
        if (!pending) onOpenChange(open);
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Mark {invoice?.number ?? 'invoice'} as paid</DialogTitle>
          <DialogDescription>
            {formatPaise(balancePaise)} is still to collect
            {invoice?.billToName ? ` from ${invoice.billToName}` : ''}. Enter less if they paid part
            of it.
          </DialogDescription>
        </DialogHeader>
        <form
          id={FORM_ID}
          noValidate
          className="space-y-4"
          onSubmit={(event) => void onSubmit(event)}
        >
          <Controller
            control={form.control}
            name="method"
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel id="payment-method-label">Paid by</FieldLabel>
                <div
                  role="radiogroup"
                  aria-labelledby="payment-method-label"
                  className="flex flex-wrap gap-2"
                >
                  {PAYMENT_METHODS.map((entry) => {
                    const selected = field.value === entry.value;
                    return (
                      <Button
                        key={entry.value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        size="sm"
                        variant={selected ? 'default' : 'outline'}
                        className={cn(!selected && 'text-muted-foreground')}
                        onClick={() => {
                          field.onChange(entry.value);
                        }}
                      >
                        {entry.label}
                      </Button>
                    );
                  })}
                </div>
                {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
              </Field>
            )}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <FormInput
              control={form.control}
              name="amount"
              label="Amount received (₹)"
              inputMode="decimal"
              autoComplete="off"
              autoFocus
              description={
                amountPaise > 0 && amountPaise < balancePaise
                  ? `${formatPaise(leftPaise)} will stay to collect.`
                  : undefined
              }
            />
            <FormInput
              control={form.control}
              name="paidOn"
              label="Received on"
              type="date"
              max={toIstDate(new Date())}
            />
          </div>
          {method !== 'cash' && methodInfo && (
            <FormInput
              control={form.control}
              name="reference"
              label={
                <>
                  {methodInfo.reference}{' '}
                  <span className="font-normal text-muted-foreground">(optional)</span>
                </>
              }
              autoComplete="off"
            />
          )}
          <FormTextarea
            control={form.control}
            name="note"
            label={
              <>
                Note <span className="font-normal text-muted-foreground">(optional)</span>
              </>
            }
            rows={2}
            placeholder="e.g. Paid at the counter, collected by Ravi"
          />
        </form>
        <DialogFooter>
          <Button
            variant="ghost"
            disabled={pending}
            onClick={() => {
              onOpenChange(false);
            }}
          >
            Cancel
          </Button>
          <Button type="submit" form={FORM_ID} disabled={pending}>
            {pending
              ? 'Saving…'
              : amountPaise > 0 && amountPaise < balancePaise
                ? 'Record part payment'
                : 'Mark as paid'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

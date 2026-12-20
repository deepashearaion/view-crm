import { useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { PAYMENT_METHODS } from '@/features/onboarding';
import {
  useRecordAdvance,
  type Advance,
  type AdvanceAgainst,
  type AdvanceMethod,
  type Quote,
} from '@/features/quotes';
import { formatCurrency, formatPaise, rupeesToPaise, toIstDate } from '@/lib/format';
import { errorMessage } from '@/services';

import type { LeadRow } from './lead-columns';

interface AdvanceDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  lead: LeadRow;
  /** This lead's quotes, newest first. */
  quotes: readonly Quote[];
  /** Advances already taken on this lead. */
  advances: readonly Advance[];
  /** The quote to start on, e.g. the one open in the Quote tab. */
  initialQuoteId?: string;
}

const AMOUNT = /^\d+(\.\d{1,2})?$/;

/**
 * Takes an advance: how much, and whether it was against a quote or the lead as a whole. It
 * comes off the invoice: balance = quote total − advance.
 */
export function AdvanceDialog(props: AdvanceDialogProps) {
  const record = useRecordAdvance();
  return (
    <Dialog
      open={props.open}
      onOpenChange={(next) => {
        if (!record.isPending) props.onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-md">
        {/* Mounted only while open, so each opening starts from a clean form. */}
        <AdvanceForm {...props} record={record} />
      </DialogContent>
    </Dialog>
  );
}

function AdvanceForm({
  onOpenChange,
  lead,
  quotes,
  advances,
  initialQuoteId,
  record,
}: AdvanceDialogProps & { record: ReturnType<typeof useRecordAdvance> }) {
  const startQuoteId = initialQuoteId ?? quotes[0]?.id ?? '';
  const [amount, setAmount] = useState('');
  const [against, setAgainst] = useState<AdvanceAgainst>(startQuoteId ? 'quote' : 'lead');
  const [quoteId, setQuoteId] = useState(startQuoteId);
  const [method, setMethod] = useState<AdvanceMethod>('upi');
  const [reference, setReference] = useState('');
  const [paidOn, setPaidOn] = useState(() => toIstDate(new Date()));
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState('');

  const quote = quotes.find((item) => item.id === quoteId);
  const methodInfo = PAYMENT_METHODS.find((entry) => entry.value === method);
  const takenOnQuote = advances
    .filter((advance) => advance.against === 'quote' && advance.quoteId === quoteId)
    .reduce((sum, advance) => sum + advance.amountPaise, 0);
  const leftOnQuote = quote ? Math.max(0, rupeesToPaise(quote.total) - takenOnQuote) : 0;

  const save = () => {
    const value = amount.trim();
    if (!AMOUNT.test(value) || Number(value) <= 0) {
      setProblem('Enter the advance amount in rupees, e.g. 5000.');
      return;
    }
    const paise = rupeesToPaise(Number(value));
    if (against === 'quote') {
      if (!quote) {
        setProblem('Pick the quote the advance is against.');
        return;
      }
      if (paise > leftOnQuote) {
        setProblem(
          `The advance can’t be more than the quote. Only ${formatPaise(leftOnQuote)} of ${quote.number} is left.`,
        );
        return;
      }
    }
    if (paidOn > toIstDate(new Date())) {
      setProblem('The date can’t be in the future.');
      return;
    }
    setProblem('');
    record.mutate(
      {
        contact_id: Number(lead.contactId),
        enquiry_seq: lead.seq,
        quote_id: against === 'quote' && quote ? Number(quote.id) : null,
        against,
        amount_paise: paise,
        method,
        reference: method === 'cash' ? '' : reference.trim(),
        paid_on: paidOn,
        note: note.trim(),
      },
      {
        onSuccess: () => {
          toast.success(
            `${formatPaise(paise)} advance recorded against ${against === 'quote' && quote ? quote.number : `Lead #${String(lead.seq)}`}.`,
          );
          onOpenChange(false);
        },
        onError: (error) => {
          setProblem(errorMessage(error, 'Couldn’t record the advance.'));
        },
      },
    );
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>Take an advance</DialogTitle>
        <DialogDescription>
          {lead.contact.fullName} · Lead #{lead.seq}. The advance comes off the invoice: balance =
          quote total − advance.
        </DialogDescription>
      </DialogHeader>

      <form
        id="advance-form"
        noValidate
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="advance-amount">Advance amount (₹)</Label>
          <Input
            id="advance-amount"
            inputMode="decimal"
            autoFocus
            placeholder="0"
            value={amount}
            onChange={(event) => {
              setAmount(event.target.value);
            }}
          />
        </div>

        <div className="space-y-2">
          <Label>Taken against</Label>
          <RadioGroup
            value={against}
            onValueChange={(value) => {
              setAgainst(value as AdvanceAgainst);
            }}
            className="grid grid-cols-2 gap-2"
          >
            <Label
              htmlFor="advance-against-quote"
              className="flex items-center gap-2 rounded-md border p-2.5 font-normal has-[:disabled]:opacity-50"
            >
              <RadioGroupItem
                id="advance-against-quote"
                value="quote"
                disabled={quotes.length === 0}
              />
              The quote
            </Label>
            <Label
              htmlFor="advance-against-lead"
              className="flex items-center gap-2 rounded-md border p-2.5 font-normal"
            >
              <RadioGroupItem id="advance-against-lead" value="lead" />
              The lead
            </Label>
          </RadioGroup>
          <p className="text-xs text-muted-foreground">
            {quotes.length === 0
              ? 'No quote yet, so it is taken against the lead. It counts towards the lead’s first invoice.'
              : against === 'quote'
                ? 'Counts towards this quote’s invoice.'
                : 'Not tied to one quote. It counts towards the lead’s first invoice.'}
          </p>
        </div>

        {against === 'quote' && quotes.length > 0 && (
          <div className="space-y-2">
            <Label htmlFor="advance-quote">Quote</Label>
            <Select value={quoteId} onValueChange={setQuoteId}>
              <SelectTrigger id="advance-quote" className="w-full">
                <SelectValue placeholder="Pick a quote" />
              </SelectTrigger>
              <SelectContent>
                {quotes.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.number} · {formatCurrency(item.total)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {quote && takenOnQuote > 0 && (
              <p className="text-xs text-muted-foreground">
                {formatPaise(takenOnQuote)} already taken; {formatPaise(leftOnQuote)} left.
              </p>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label htmlFor="advance-method">Paid by</Label>
            <Select
              value={method}
              onValueChange={(value) => {
                setMethod(value as AdvanceMethod);
              }}
            >
              <SelectTrigger id="advance-method" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PAYMENT_METHODS.map((entry) => (
                  <SelectItem key={entry.value} value={entry.value}>
                    {entry.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="advance-date">Received on</Label>
            <Input
              id="advance-date"
              type="date"
              max={toIstDate(new Date())}
              value={paidOn}
              onChange={(event) => {
                setPaidOn(event.target.value);
              }}
            />
          </div>
        </div>

        {method !== 'cash' && (
          <div className="space-y-2">
            <Label htmlFor="advance-reference">{methodInfo?.reference || 'Reference'}</Label>
            <Input
              id="advance-reference"
              value={reference}
              onChange={(event) => {
                setReference(event.target.value);
              }}
            />
          </div>
        )}

        <div className="space-y-2">
          <Label htmlFor="advance-note">Note (optional)</Label>
          <Textarea
            id="advance-note"
            rows={2}
            value={note}
            onChange={(event) => {
              setNote(event.target.value);
            }}
          />
        </div>

        {problem && (
          <p role="alert" className="text-sm text-destructive">
            {problem}
          </p>
        )}
      </form>

      <DialogFooter>
        <Button
          variant="ghost"
          disabled={record.isPending}
          onClick={() => {
            onOpenChange(false);
          }}
        >
          Cancel
        </Button>
        <Button type="submit" form="advance-form" disabled={record.isPending}>
          {record.isPending ? 'Saving…' : 'Record advance'}
        </Button>
      </DialogFooter>
    </>
  );
}

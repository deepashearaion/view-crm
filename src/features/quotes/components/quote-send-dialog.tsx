import { Copy, Mail, MessageCircle } from 'lucide-react';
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
import { Textarea } from '@/components/ui/textarea';
import type { Contact } from '@/features/contacts';
import { formatCurrency, formatDate } from '@/lib/format';

import { lineTaxable, quoteTotals } from '../totals';
import type { Quote } from '../types';

function quoteMessage(quote: Quote, contact: Contact | undefined): string {
  const totals = quoteTotals(quote.lines, quote.overallDiscount);
  const lines = quote.lines.map(
    (line) =>
      `• ${line.description} × ${String(line.quantity)}: ${formatCurrency(lineTaxable(line))}`,
  );
  return [
    `Hi${contact?.fullName ? ` ${contact.fullName.split(' ')[0]}` : ''}, here is your quote ${quote.number} for ${quote.title}:`,
    '',
    ...lines,
    '',
    `Total with GST: ${formatCurrency(totals.total)}`,
    quote.validUntil ? `Valid until ${formatDate(quote.validUntil)}.` : '',
    quote.notes,
  ]
    .filter((line, index, all) => line !== '' || all[index - 1] !== '')
    .join('\n')
    .trim();
}

export function QuoteSendDialog({
  open,
  onOpenChange,
  quote,
  contact,
  pending,
  onSent,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  quote: Quote;
  contact: Contact | undefined;
  pending: boolean;
  onSent: (via: string) => void;
}) {
  const message = quoteMessage(quote, contact);
  const phone = (contact?.mobile ?? '').replace(/\D/g, '');
  const whatsapp = phone
    ? `https://wa.me/${phone.length === 10 ? `91${phone}` : phone}?text=${encodeURIComponent(message)}`
    : '';
  const email = contact?.email
    ? `mailto:${contact.email}?subject=${encodeURIComponent(`Quote ${quote.number}: ${quote.title}`)}&body=${encodeURIComponent(message)}`
    : '';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Send {quote.number}</DialogTitle>
          <DialogDescription>
            Open WhatsApp or email with the quote written out, then mark it as sent.
          </DialogDescription>
        </DialogHeader>
        <Textarea readOnly rows={9} value={message} className="font-mono text-xs" />
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" asChild disabled={!whatsapp}>
            {whatsapp ? (
              <a href={whatsapp} target="_blank" rel="noreferrer">
                <MessageCircle aria-hidden />
                WhatsApp
              </a>
            ) : (
              <span>
                <MessageCircle aria-hidden />
                No mobile number
              </span>
            )}
          </Button>
          <Button variant="outline" size="sm" asChild disabled={!email}>
            {email ? (
              <a href={email}>
                <Mail aria-hidden />
                Email
              </a>
            ) : (
              <span>
                <Mail aria-hidden />
                No email
              </span>
            )}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void navigator.clipboard.writeText(message).then(
                () => toast.success('Quote copied.'),
                () => toast.error('Couldn’t copy. Select the text and copy it yourself.'),
              );
            }}
          >
            <Copy aria-hidden />
            Copy
          </Button>
        </div>
        <DialogFooter className="flex-wrap gap-2 sm:justify-between">
          <span className="self-center text-sm text-muted-foreground">Mark as sent by:</span>
          <div className="flex flex-wrap gap-2">
            {(['WhatsApp', 'email', 'other'] as const).map((via) => (
              <Button
                key={via}
                variant={via === 'WhatsApp' ? 'default' : 'outline'}
                disabled={pending}
                onClick={() => {
                  onSent(via);
                }}
              >
                {via === 'WhatsApp' ? 'WhatsApp' : via === 'email' ? 'Email' : 'Other'}
              </Button>
            ))}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

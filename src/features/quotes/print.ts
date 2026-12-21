import { formatCurrency, formatDate } from '@/lib/format';

import { lineTaxable, quoteTotals } from './totals';
import type { Quote } from './types';

/** Who the quote is from, printed in its header (the billing profile). */
export interface QuoteSeller {
  legalName: string;
  gstin: string;
  address: string;
  email: string;
  phone: string;
}

/** Who the quote is for. */
export interface QuoteCustomer {
  fullName: string;
  email: string;
  mobile: string;
}

const escape = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const multiline = (value: string) => escape(value).replace(/\n/g, '<br>');

/** The quote as a standalone, print-ready HTML page. */
export function quoteDocument(
  quote: Quote,
  customer: QuoteCustomer | undefined,
  seller: QuoteSeller | undefined,
): string {
  const totals = quoteTotals(quote.lines, quote.overallDiscount);
  const rows = quote.lines
    .map(
      (line, index) => `<tr>
        <td>${String(index + 1)}</td>
        <td>${escape(line.description)}</td>
        <td class="num">${String(line.quantity)}</td>
        <td class="num">${formatCurrency(line.unitPrice)}</td>
        <td class="num">${line.discountPercent > 0 ? `${String(line.discountPercent)}%` : '—'}</td>
        <td class="num">${String(line.taxPercent)}%</td>
        <td class="num">${formatCurrency(lineTaxable(line))}</td>
      </tr>`,
    )
    .join('');
  const sellerBlock = seller?.legalName
    ? `<div class="party">
        <p class="name">${escape(seller.legalName)}</p>
        ${seller.address ? `<p>${multiline(seller.address)}</p>` : ''}
        ${seller.gstin ? `<p>GSTIN ${escape(seller.gstin)}</p>` : ''}
        <p>${[seller.phone, seller.email].filter(Boolean).map(escape).join(' · ')}</p>
      </div>`
    : '<div></div>';
  const customerBlock = customer
    ? `<div class="party">
        <p class="label">Quote for</p>
        <p class="name">${escape(customer.fullName)}</p>
        <p>${[customer.mobile, customer.email].filter(Boolean).map(escape).join(' · ')}</p>
      </div>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escape(quote.number)}</title>
<style>
  @page { size: A4; margin: 16mm; }
  * { box-sizing: border-box; }
  body { font: 12px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; color: #1a1a1a; margin: 0; }
  header { display: flex; justify-content: space-between; gap: 24px; border-bottom: 2px solid #1a1a1a; padding-bottom: 12px; }
  h1 { font-size: 22px; margin: 0; letter-spacing: 0.04em; }
  .meta { text-align: right; }
  .meta p, .party p { margin: 0; }
  .parties { display: flex; justify-content: space-between; gap: 24px; margin: 16px 0; }
  .name { font-weight: 600; font-size: 13px; }
  .label { color: #666; font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; }
  .title { font-size: 14px; font-weight: 600; margin: 8px 0 12px; }
  table { width: 100%; border-collapse: collapse; }
  th { text-align: left; font-size: 11px; color: #555; border-bottom: 1px solid #ccc; padding: 6px 4px; }
  td { border-bottom: 1px solid #eee; padding: 6px 4px; vertical-align: top; }
  .num { text-align: right; white-space: nowrap; }
  .totals { margin-left: auto; margin-top: 12px; width: 280px; }
  .totals div { display: flex; justify-content: space-between; padding: 3px 0; }
  .totals .grand { border-top: 1px solid #1a1a1a; font-weight: 700; font-size: 14px; margin-top: 4px; padding-top: 6px; }
  .notes { margin-top: 20px; }
  footer { margin-top: 28px; color: #666; font-size: 11px; }
</style>
</head>
<body>
  <header>
    ${sellerBlock}
    <div class="meta">
      <h1>QUOTATION</h1>
      <p><strong>${escape(quote.number)}</strong></p>
      <p>Date ${formatDate(quote.createdAt)}</p>
      ${quote.validUntil ? `<p>Valid until ${formatDate(quote.validUntil)}</p>` : ''}
    </div>
  </header>
  <div class="parties">${customerBlock}</div>
  <p class="title">${escape(quote.title)}</p>
  <table>
    <thead><tr>
      <th>#</th><th>Description</th><th class="num">Qty</th><th class="num">Rate</th>
      <th class="num">Disc.</th><th class="num">GST</th><th class="num">Amount</th>
    </tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <div class="totals">
    <div><span>Subtotal</span><span>${formatCurrency(totals.gross)}</span></div>
    ${totals.discount > 0 ? `<div><span>Discount</span><span>−${formatCurrency(totals.discount)}</span></div>` : ''}
    <div><span>Taxable</span><span>${formatCurrency(totals.taxable)}</span></div>
    <div><span>GST</span><span>${formatCurrency(totals.tax)}</span></div>
    <div class="grand"><span>Total</span><span>${formatCurrency(totals.total)}</span></div>
  </div>
  ${quote.notes ? `<div class="notes"><p class="label">Notes</p><p>${multiline(quote.notes)}</p></div>` : ''}
  <footer>This is a quotation, not a tax invoice. Prices are subject to availability at the time of booking.</footer>
</body>
</html>`;
}

/**
 * Opens the browser's print dialog for the quote, where "Save as PDF" downloads it. Printed from
 * a hidden frame, so the page itself is untouched and no popup is needed.
 */
export function printQuote(
  quote: Quote,
  customer: QuoteCustomer | undefined,
  seller: QuoteSeller | undefined,
): void {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  document.body.appendChild(frame);
  const remove = () => {
    frame.remove();
  };
  frame.onload = () => {
    const view = frame.contentWindow;
    if (!view) {
      remove();
      return;
    }
    view.addEventListener('afterprint', () => {
      setTimeout(remove, 0);
    });
    view.focus();
    view.print();
  };
  frame.srcdoc = quoteDocument(quote, customer, seller);
}

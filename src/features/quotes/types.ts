/** Give a quote: you price it yourself. Request a quote: an admin approves it first. */
export type QuoteKind = 'given' | 'requested';

/**
 * given:     draft → sent → accepted | declined
 * requested: pending_approval → approved → sent → accepted | declined, or → rejected
 */
export type QuoteStatus =
  'draft' | 'pending_approval' | 'approved' | 'rejected' | 'sent' | 'accepted' | 'declined';

export type QuoteAction =
  | 'created'
  | 'requested'
  | 'edited'
  | 'approved'
  | 'rejected'
  | 'sent'
  | 'accepted'
  | 'declined'
  | 'invoiced';

/** A discount on the whole quote, on top of any line discounts: rupees or a percent. */
export type OverallDiscountType = 'amount' | 'percent';

export interface OverallDiscount {
  type: OverallDiscountType;
  /** Rupees for `amount`, 0–100 for `percent`. */
  value: number;
}

/** Amounts in rupees, like the products catalogue. */
export interface QuoteLineDto {
  product_id: number | null;
  description: string;
  quantity: number;
  unit_price: number;
  discount_percent: number;
  tax_percent: number;
}

export interface QuoteEventDto {
  at: string;
  by: number | null;
  action: QuoteAction;
  note: string;
}

/** GET /api/quotes item. */
export interface QuoteDto {
  id: number;
  /** QT-0001 */
  number: string;
  kind: QuoteKind;
  status: QuoteStatus;
  contact_id: number | null;
  /** The lead (enquiry) this quote answers; `c{contactId}` for a contact's first enquiry. */
  enquiry_id: string | null;
  enquiry_seq: number | null;
  title: string;
  lines: QuoteLineDto[];
  /** Absent on quotes saved before the overall discount existed. */
  overall_discount_type?: OverallDiscountType;
  overall_discount_value?: number;
  /** Shown to the customer. */
  notes: string;
  /** Why it was requested, for the approver. */
  request_note: string;
  /** YYYY-MM-DD */
  valid_until: string | null;
  created_by: number | null;
  decided_by: number | null;
  decided_at: string | null;
  decision_note: string;
  sent_at: string | null;
  sent_via: string;
  answered_at: string | null;
  answer_note: string;
  /** The invoice raised from this quote. Absent on quotes saved before invoices were linked. */
  invoice_id?: number | null;
  history: QuoteEventDto[];
  created_at: string;
  updated_at: string;
}

/** POST /api/quotes body. */
export interface QuoteCreateDto {
  kind: QuoteKind;
  contact_id: number | null;
  enquiry_id: string | null;
  enquiry_seq: number | null;
  title: string;
  lines: QuoteLineDto[];
  overall_discount_type?: OverallDiscountType;
  overall_discount_value?: number;
  notes: string;
  request_note: string;
  valid_until: string | null;
}

/** PATCH /api/quotes/{id} body: drafts and quotes waiting for approval only. */
export type QuotePatchDto = Partial<Omit<QuoteCreateDto, 'kind'>>;

/** POST /api/quotes/{id}/{decision} body. */
export interface QuoteDecisionDto {
  note?: string;
  via?: string;
}

export type QuoteDecision = 'approve' | 'reject' | 'send' | 'accept' | 'decline';

export interface QuoteLine {
  productId: string | null;
  description: string;
  quantity: number;
  unitPrice: number;
  discountPercent: number;
  taxPercent: number;
}

export interface QuoteEvent {
  at: string;
  by: string | null;
  action: QuoteAction;
  note: string;
}

export interface Quote {
  id: string;
  number: string;
  kind: QuoteKind;
  status: QuoteStatus;
  contactId: string | null;
  enquiryId: string | null;
  enquirySeq: number | null;
  title: string;
  lines: QuoteLine[];
  overallDiscount: OverallDiscount;
  notes: string;
  requestNote: string;
  validUntil: string | null;
  createdBy: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionNote: string;
  sentAt: string | null;
  sentVia: string;
  answeredAt: string | null;
  answerNote: string;
  /** The invoice raised from this (accepted) quote. */
  invoiceId: string | null;
  history: QuoteEvent[];
  createdAt: string;
  updatedAt: string;
  /** Total with GST, in rupees. */
  total: number;
}

export interface QuoteTotals {
  /** Before any discount. */
  gross: number;
  /** Line discounts plus the overall discount. */
  discount: number;
  /** The overall discount alone, in rupees. */
  overallDiscount: number;
  /** All discounts as a percent of the gross amount. */
  discountPercent: number;
  taxable: number;
  tax: number;
  total: number;
}

// ---- Advances: money taken before the invoice, against a quote or a lead ----

/** What an advance was taken against: one quote, or the lead as a whole. */
export type AdvanceAgainst = 'quote' | 'lead';

/** Same methods as invoice payments. */
export type AdvanceMethod = 'cash' | 'upi' | 'bank_transfer' | 'cheque' | 'card' | 'other';

/** GET /api/advances item. Mocked until the API serves it. */
export interface AdvanceDto {
  id: number;
  contact_id: number;
  /** The lead, by contact and lead number: a first lead's id changes once it is saved. */
  enquiry_seq: number;
  /** Set when taken against a quote. */
  quote_id: number | null;
  against: AdvanceAgainst;
  /** Set when taken while creating an invoice: it counts towards that invoice. */
  invoice_id?: number | null;
  amount_paise: number;
  method: AdvanceMethod;
  reference: string;
  /** YYYY-MM-DD */
  paid_on: string;
  note: string;
  recorded_by: number | null;
  created_at: string;
}

export type AdvanceCreateDto = Omit<AdvanceDto, 'id' | 'recorded_by' | 'created_at'>;

export interface Advance {
  id: string;
  contactId: string;
  enquirySeq: number;
  quoteId: string | null;
  against: AdvanceAgainst;
  invoiceId: string | null;
  amountPaise: number;
  method: AdvanceMethod;
  reference: string;
  paidOn: string;
  note: string;
  recordedBy: string | null;
  createdAt: string;
}

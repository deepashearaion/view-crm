import { z } from 'zod';

const optionalTenDigits = (label: string) =>
  z
    .string()
    .trim()
    .transform((value) => value.replace(/\D/g, ''))
    .refine((digits) => digits === '' || digits.length === 10, {
      message: `${label} must be exactly 10 digits.`,
    });

export const contactFormSchema = z
  .object({
    firstName: z.string().trim().min(1, 'First name is required.'),
    lastName: z.string().trim(),
    email: z.union([z.literal(''), z.email('Please enter a valid email address.')]),
    countryCode: z.string().min(1),
    mobile: optionalTenDigits('Mobile number'),
    alternateMobile: optionalTenDigits('Alternate mobile'),
    companyId: z
      .string()
      .trim()
      .refine((value) => value === '' || /^\d+$/.test(value), {
        message: 'Company ID must be a number.',
      }),
    leadStatusId: z.string().min(1, 'Choose a lead status.'),
    leadOwnerId: z.string(),
    destination: z.string().trim(),
    source: z.string().trim(),
    notes: z.string().trim().max(2000, 'Notes can be at most 2000 characters.'),
    /**
     * User-defined fields, keyed by field id. A field the contact never filled in arrives as
     * undefined (or as whatever the API stored): treat it as blank instead of blocking the save.
     */
    customFields: z.record(z.string(), z.union([z.string(), z.boolean()]).catch('')),
  })
  // POST /api/v1/leads needs first_name plus an email or a mobile number.
  .refine((values) => values.email !== '' || values.mobile !== '', {
    message: 'Enter an email or a mobile number.',
    path: ['mobile'],
  });

/** What can be logged by hand: a note, or a call or text with the customer. */
export const ACTIVITY_LOG_KINDS = ['note', 'call_text'] as const;

/** How a call / text happened. */
export const CALL_TEXT_SOURCE_IDS = ['call', 'whatsapp', 'sms', 'email'] as const;

/**
 * Log activity on a contact's timeline. A note has only its notes. A call / text has when it
 * happened, how (call, WhatsApp, SMS or email) and notes.
 */
export const activityFormSchema = z
  .object({
    kind: z.enum(ACTIVITY_LOG_KINDS),
    occurredAt: z.date().optional(),
    source: z.union([z.enum(CALL_TEXT_SOURCE_IDS), z.literal('')]),
    notes: z.string().trim().max(5000, 'Notes can be at most 5000 characters.'),
  })
  .superRefine((values, context) => {
    if (values.kind === 'note') {
      if (!values.notes)
        context.addIssue({ code: 'custom', message: 'Write a note.', path: ['notes'] });
      return;
    }
    if (!values.occurredAt)
      context.addIssue({
        code: 'custom',
        message: 'Pick the date and time.',
        path: ['occurredAt'],
      });
    else if (values.occurredAt.getTime() > Date.now() + 60_000)
      context.addIssue({
        code: 'custom',
        message: 'The date and time can’t be in the future.',
        path: ['occurredAt'],
      });
    if (!values.source)
      context.addIssue({
        code: 'custom',
        message: 'Pick call, WhatsApp, SMS or email.',
        path: ['source'],
      });
  });

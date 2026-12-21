/** Default country code for numbers stored without one (the CRM is used in India). */
const DEFAULT_COUNTRY = '91';

/**
 * A phone number in international form, digits only: "+91 98765 43210", "098765 43210" and
 * "9876543210" all become "919876543210". Empty when there is no usable number.
 */
export function internationalDigits(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 10) return `${DEFAULT_COUNTRY}${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `${DEFAULT_COUNTRY}${digits.slice(1)}`;
  return digits.length >= 8 ? digits : '';
}

/** Opens the phone's dialer, or the computer's calling app (Teams, Skype, Phone Link…). */
export function telHref(phone: string): string {
  const digits = internationalDigits(phone);
  return digits ? `tel:+${digits}` : '';
}

/** Opens a WhatsApp chat: the app when it is installed, otherwise WhatsApp Web. */
export function whatsappHref(phone: string, text = ''): string {
  const digits = internationalDigits(phone);
  if (!digits) return '';
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}

/** Opens the default email app with a new message. */
export function mailtoHref(email: string, subject = ''): string {
  const address = email.trim();
  if (!address) return '';
  return `mailto:${address}${subject ? `?subject=${encodeURIComponent(subject)}` : ''}`;
}

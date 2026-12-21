import { Mail, MessageCircle, Phone } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { mailtoHref, telHref, whatsappHref } from '@/lib/contact-links';

interface ContactReachButtonsProps {
  name: string;
  mobile: string;
  email: string;
}

/**
 * Call, WhatsApp and Email for a contact or lead. Each opens the app the device uses for it:
 * the dialer, WhatsApp (app or web) and the default mail app. Missing details hide the button.
 */
export function ContactReachButtons({ name, mobile, email }: ContactReachButtonsProps) {
  const call = telHref(mobile);
  const whatsapp = whatsappHref(mobile);
  const mail = mailtoHref(email);
  const who = name || 'this contact';
  return (
    <>
      {call && (
        <Button variant="outline" size="sm" asChild>
          <a href={call} aria-label={`Call ${who}`}>
            <Phone aria-hidden />
            Call
          </a>
        </Button>
      )}
      {whatsapp && (
        <Button variant="outline" size="sm" asChild>
          <a
            href={whatsapp}
            target="_blank"
            rel="noreferrer"
            aria-label={`WhatsApp ${who} (opens WhatsApp)`}
          >
            <MessageCircle aria-hidden />
            WhatsApp
          </a>
        </Button>
      )}
      {mail && (
        <Button variant="outline" size="sm" asChild>
          <a href={mail} aria-label={`Email ${who}`}>
            <Mail aria-hidden />
            Email
          </a>
        </Button>
      )}
    </>
  );
}

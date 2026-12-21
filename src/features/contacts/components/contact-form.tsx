import { Settings2 } from 'lucide-react';
import { useState } from 'react';
import { Controller, type Control } from 'react-hook-form';

import { FormInput } from '@/components/form/form-input';
import { FormSelect, type SelectOption } from '@/components/form/form-select';
import { optionsFrom } from '@/components/form/options';
import { FormTextarea } from '@/components/form/form-textarea';
import { Button } from '@/components/ui/button';
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { useUsers } from '@/features/auth';
import { useCompanies, type CustomFieldDefinition } from '@/features/companies';

import { COUNTRY_CODES, DESTINATIONS, LEAD_SOURCES, LEAD_STATUSES } from '../constants';
import { useContactFields } from '../hooks/use-contact-fields';
import type { ContactFormValues } from '../types';

import { ContactFieldsDialog } from './contact-fields-dialog';

const statusOptions: SelectOption[] = LEAD_STATUSES.map((status) => ({
  value: String(status.id),
  label: status.label,
}));

const countryOptions: SelectOption[] = COUNTRY_CODES.map((entry) => ({
  value: entry.code,
  label: `${entry.code} ${entry.country}`,
}));

function CustomFieldInput({
  control,
  field: definition,
}: {
  control: Control<ContactFormValues>;
  field: CustomFieldDefinition;
}) {
  const id = `contact-custom-${definition.id}`;
  return (
    <Controller
      control={control}
      name={`customFields.${definition.id}`}
      render={({ field }) =>
        definition.type === 'checkbox' ? (
          <Field orientation="horizontal" className="rounded-lg border p-3">
            <FieldLabel htmlFor={id} className="flex-1">
              {definition.label}
            </FieldLabel>
            <Switch
              id={id}
              checked={field.value === true}
              onCheckedChange={field.onChange}
              onBlur={field.onBlur}
            />
          </Field>
        ) : (
          <Field>
            <FieldLabel htmlFor={id}>{definition.label}</FieldLabel>
            <Input
              id={id}
              name={field.name}
              inputMode={definition.type === 'number' ? 'decimal' : undefined}
              value={typeof field.value === 'string' ? field.value : ''}
              onChange={field.onChange}
              onBlur={field.onBlur}
            />
          </Field>
        )
      }
    />
  );
}

interface ContactFormProps {
  control: Control<ContactFormValues>;
  /** Org-wide create/edit access may pick the owner; otherwise the user owns what they create. */
  canReassign: boolean;
  /** New contacts without an owner are routed by the assignment rules. */
  isCreate: boolean;
}

export function ContactForm({ control, canReassign, isCreate }: ContactFormProps) {
  const { data: users = [] } = useUsers();
  const ownerOptions: SelectOption[] = users.map((user) => ({ value: user.id, label: user.name }));
  const { data: companies = [] } = useCompanies();
  const companyOptions: SelectOption[] = companies.map((company) => ({
    value: company.id,
    label: company.name,
  }));
  const { data: customFields = [] } = useContactFields();
  const [fieldsOpen, setFieldsOpen] = useState(false);

  return (
    <FieldGroup className="gap-8">
      <FieldSet>
        <FieldLegend>Contact</FieldLegend>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormInput
            control={control}
            name="firstName"
            label="First name"
            autoComplete="off"
            autoFocus
          />
          <FormInput control={control} name="lastName" label="Last name" autoComplete="off" />
          <FormInput
            control={control}
            name="email"
            label="Email"
            type="email"
            autoComplete="off"
            fieldClassName="sm:col-span-2"
          />
          <FormSelect
            control={control}
            name="countryCode"
            label="Country code"
            options={countryOptions}
          />
          <FormInput
            control={control}
            name="mobile"
            label="Mobile"
            inputMode="tel"
            placeholder="10-digit number"
            description="An email or a mobile number is required."
          />
          <FormInput
            control={control}
            name="alternateMobile"
            label="Alternate mobile"
            inputMode="tel"
            placeholder="Optional"
          />
          <FormSelect
            control={control}
            name="companyId"
            label="Company"
            options={companyOptions}
            allowEmpty
            placeholder="No company"
          />
        </div>
        <FormTextarea control={control} name="notes" label="Notes" rows={3} />
      </FieldSet>

      {/* A lead's details are edited on the lead itself; only a new contact starts Lead #1 here. */}
      {isCreate && (
        <FieldSet>
          <FieldLegend>Lead</FieldLegend>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormSelect
              control={control}
              name="leadStatusId"
              label="Lead status"
              options={statusOptions}
            />
            {canReassign && (
              <FormSelect
                control={control}
                name="leadOwnerId"
                label="Lead owner"
                options={ownerOptions}
                allowEmpty
                placeholder="Auto-assign"
                description="Leave empty to route the lead with the assignment rules."
              />
            )}
            <FormSelect
              control={control}
              name="source"
              label="Lead source"
              options={optionsFrom(LEAD_SOURCES)}
              allowEmpty
            />
            <FormInput
              control={control}
              name="destination"
              label="Destination"
              list="destination-options"
              placeholder="e.g. Goa"
            />
            <datalist id="destination-options">
              {DESTINATIONS.map((destination) => (
                <option key={destination} value={destination} />
              ))}
            </datalist>
          </div>
        </FieldSet>
      )}

      <FieldSet>
        <div className="flex items-center justify-between gap-2">
          <FieldLegend className="mb-0">Custom fields</FieldLegend>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setFieldsOpen(true);
            }}
          >
            <Settings2 aria-hidden />
            Customize
          </Button>
        </div>
        {customFields.length > 0 ? (
          <div className="grid gap-4 sm:grid-cols-2">
            {customFields.map((field) => (
              <CustomFieldInput key={field.id} control={control} field={field} />
            ))}
          </div>
        ) : (
          <FieldDescription>
            No custom fields yet. Use Customize to add your own, like travel date or spoken
            language.
          </FieldDescription>
        )}
      </FieldSet>
      <ContactFieldsDialog open={fieldsOpen} onOpenChange={setFieldsOpen} />
    </FieldGroup>
  );
}

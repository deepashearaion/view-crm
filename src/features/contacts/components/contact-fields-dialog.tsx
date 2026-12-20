import { zodResolver } from '@hookform/resolvers/zod';
import { Trash2 } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';

import { FormInput } from '@/components/form/form-input';
import { FormSelect } from '@/components/form/form-select';
import { InlineAlert } from '@/components/feedback/inline-alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FieldGroup } from '@/components/ui/field';
import {
  CUSTOM_FIELD_TYPES,
  customFieldSchema,
  type CustomFieldFormValues,
} from '@/features/companies';
import { errorMessage } from '@/services';

import {
  useContactFields,
  useCreateContactField,
  useDeleteContactField,
} from '../hooks/use-contact-fields';

interface ContactFieldsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const typeLabel = (type: string) =>
  CUSTOM_FIELD_TYPES.find((entry) => entry.value === type)?.label ?? type;

/** Adds and removes custom contact fields. Each shows in the form, the details and as a column. */
export function ContactFieldsDialog({ open, onOpenChange }: ContactFieldsDialogProps) {
  const { data: fields = [] } = useContactFields();
  const createField = useCreateContactField();
  const deleteField = useDeleteContactField();
  const form = useForm<CustomFieldFormValues>({
    resolver: zodResolver(customFieldSchema),
    defaultValues: { label: '', type: 'text' },
  });

  const onSubmit = form.handleSubmit((values) => {
    createField.mutate(values, {
      onSuccess: (field) => {
        toast.success(`Field “${field.label}” added.`);
        form.reset();
      },
    });
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Customize fields</DialogTitle>
          <DialogDescription>
            Add your own fields to every contact, like travel date or spoken language. Each one also
            becomes a column you can show in the contacts table.
          </DialogDescription>
        </DialogHeader>

        {fields.length > 0 && (
          <ul className="divide-y rounded-lg border">
            {fields.map((field) => (
              <li key={field.id} className="flex items-center gap-2 py-1.5 pr-1.5 pl-3 text-sm">
                <span className="min-w-0 flex-1 truncate">{field.label}</span>
                <span className="text-xs text-muted-foreground">{typeLabel(field.type)}</span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-7 text-muted-foreground hover:text-destructive"
                  aria-label={`Remove ${field.label}`}
                  disabled={deleteField.isPending}
                  onClick={() => {
                    deleteField.mutate(field.id, {
                      onSuccess: () => toast.success(`Field “${field.label}” removed.`),
                      onError: (error) =>
                        toast.error(errorMessage(error, 'Couldn’t remove the field.')),
                    });
                  }}
                >
                  <Trash2 aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        )}

        <form
          id="contact-field-form"
          onSubmit={(event) => {
            // Opened from inside the contact form: React bubbles submit through the portal.
            event.stopPropagation();
            void onSubmit(event);
          }}
          noValidate
        >
          <FieldGroup>
            {createField.isError && (
              <InlineAlert>
                {errorMessage(createField.error, 'Couldn’t add the field.')}
              </InlineAlert>
            )}
            <div className="grid gap-4 sm:grid-cols-[1fr_9rem]">
              <FormInput control={form.control} name="label" label="New field name" autoFocus />
              <FormSelect
                control={form.control}
                name="type"
                label="Type"
                options={CUSTOM_FIELD_TYPES.map((type) => ({
                  value: type.value,
                  label: type.label,
                }))}
              />
            </div>
          </FieldGroup>
        </form>
        <DialogFooter>
          <Button
            variant="ghost"
            onClick={() => {
              onOpenChange(false);
            }}
          >
            Done
          </Button>
          <Button type="submit" form="contact-field-form" disabled={createField.isPending}>
            {createField.isPending ? 'Adding…' : 'Add field'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

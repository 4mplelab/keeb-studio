import * as React from 'react';
import {RadioGroup as RadioGroupPrimitive} from 'radix-ui';
import {cn} from '../../lib/utils';

/* Radio group (Radix UI): arrow keys move between the choices. */
export const RadioGroup = (props: React.ComponentProps<typeof RadioGroupPrimitive.Root>) => <RadioGroupPrimitive.Root data-slot="radio-group" {...props} />;

/** The round dot. For a choice drawn some other way (cards), use RadioGroupCard. */
export function RadioGroupItem({className, ...props}: React.ComponentProps<typeof RadioGroupPrimitive.Item>) {
  return (
    <RadioGroupPrimitive.Item data-slot="radio-group-item" className={cn(
      'flex size-4 flex-none items-center justify-center rounded-full border border-muted bg-panel transition-colors hover:border-text data-[state=checked]:border-text disabled:opacity-40', className)} {...props}>
      <RadioGroupPrimitive.Indicator className="size-2 rounded-full bg-text" />
    </RadioGroupPrimitive.Item>
  );
}
export const RadioGroupCard = (props: React.ComponentProps<typeof RadioGroupPrimitive.Item>) => <RadioGroupPrimitive.Item data-slot="radio-group-card" {...props} />;

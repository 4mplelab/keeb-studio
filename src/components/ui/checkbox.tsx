import * as React from 'react';
import {Checkbox as CheckboxPrimitive} from 'radix-ui';
import {cn} from '../../lib/utils';

/* Checkbox (Radix UI) in the app's colours. Put it inside a <label> with its text. */
export function Checkbox({className, ...props}: React.ComponentProps<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root data-slot="checkbox" className={cn(
      'peer flex size-4 flex-none items-center justify-center rounded-[4px] border border-muted bg-panel transition-colors',
      'hover:border-text data-[state=checked]:border-text data-[state=checked]:bg-text data-[state=checked]:text-ground disabled:opacity-40', className)} {...props}>
      <CheckboxPrimitive.Indicator data-slot="checkbox-indicator">
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 5.2l2 2 4-4.4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}

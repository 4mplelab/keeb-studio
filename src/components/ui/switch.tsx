import * as React from 'react';
import {Switch as SwitchPrimitive} from 'radix-ui';
import {cn} from '../../lib/utils';

/* On/off switch (Radix UI). */
export function Switch({className, ...props}: React.ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root data-slot="switch" className={cn(
      'relative h-[22px] w-10 flex-none rounded-full bg-line transition-colors data-[state=checked]:bg-text disabled:opacity-40', className)} {...props}>
      <SwitchPrimitive.Thumb data-slot="switch-thumb" className="block size-4 translate-x-[3px] rounded-full bg-panel shadow-sm transition-transform data-[state=checked]:translate-x-[21px]" />
    </SwitchPrimitive.Root>
  );
}

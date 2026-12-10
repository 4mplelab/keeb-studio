import * as React from 'react';
import {Popover as PopoverPrimitive} from 'radix-ui';
import {cn} from '../../lib/utils';

/* Popover (Radix UI), as shadcn/ui builds it (UniStock), in this app's colours and motion. */
export const Popover = (props: React.ComponentProps<typeof PopoverPrimitive.Root>) => <PopoverPrimitive.Root data-slot="popover" {...props} />;
export const PopoverTrigger = (props: React.ComponentProps<typeof PopoverPrimitive.Trigger>) => <PopoverPrimitive.Trigger data-slot="popover-trigger" {...props} />;

export function PopoverContent({className, align = 'end', sideOffset = 8, ...props}: React.ComponentProps<typeof PopoverPrimitive.Content>) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content data-slot="popover-content" align={align} sideOffset={sideOffset} collisionPadding={16} className={cn(
        'z-50 w-[min(400px,calc(100vw-32px))] origin-(--radix-popover-content-transform-origin) rounded-[10px] border border-line bg-panel px-[18px] py-4 text-text outline-none',
        'shadow-[0_12px_32px_-8px_rgba(0,0,0,0.3)] data-[state=open]:animate-pop-in', className)} {...props} />
    </PopoverPrimitive.Portal>
  );
}
export const PopoverAnchor = (props: React.ComponentProps<typeof PopoverPrimitive.Anchor>) => <PopoverPrimitive.Anchor data-slot="popover-anchor" {...props} />;

import * as React from 'react';
import {Tooltip as TooltipPrimitive} from 'radix-ui';
import {cn} from '../../lib/utils';

/* Tooltip (Radix UI) instead of the browser's title: it appears sooner, in the app's look. */
export const TooltipProvider = (props: React.ComponentProps<typeof TooltipPrimitive.Provider>) => <TooltipPrimitive.Provider delayDuration={300} {...props} />;

export function TooltipContent({className, sideOffset = 6, ...props}: React.ComponentProps<typeof TooltipPrimitive.Content>) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content data-slot="tooltip-content" sideOffset={sideOffset} collisionPadding={8} className={cn(
        'z-[60] max-w-[280px] origin-(--radix-tooltip-content-transform-origin) rounded-md bg-text px-2.5 py-1.5 text-xs text-ground shadow-md data-[state=delayed-open]:animate-pop-in', className)} {...props} />
    </TooltipPrimitive.Portal>
  );
}

/**
 * A tooltip on one element: <Tip label="…"><button …/></Tip>. The element must take a ref (a native element does).
 * A disabled button gets no pointer events, so wrap it in a <span> when the tip should still show.
 */
export function Tip({label, side, delay, children}: {label: React.ReactNode; side?: 'top' | 'bottom' | 'left' | 'right'; /** ms before it shows (the app's 300 by default). */ delay?: number; children: React.ReactElement}) {
  if (!label) return children;
  return (
    <TooltipPrimitive.Root delayDuration={delay}>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipContent side={side}>{label}</TooltipContent>
    </TooltipPrimitive.Root>
  );
}

import * as React from 'react';
import {Dialog as DialogPrimitive} from 'radix-ui';
import {cn} from '../../lib/utils';

/* Dialog (Radix UI), as shadcn/ui builds it (UniStock): focus kept inside, Esc and a click outside close it. */
export const Dialog = (props: React.ComponentProps<typeof DialogPrimitive.Root>) => <DialogPrimitive.Root data-slot="dialog" {...props} />;
export const DialogClose = (props: React.ComponentProps<typeof DialogPrimitive.Close>) => <DialogPrimitive.Close data-slot="dialog-close" {...props} />;

export function DialogContent({className, overlayClassName, ...props}: React.ComponentProps<typeof DialogPrimitive.Content> & {overlayClassName?: string}) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay data-slot="dialog-overlay" className={cn('fixed inset-0 z-50 bg-black/40 data-[state=open]:animate-fade-in', overlayClassName)} />
      <DialogPrimitive.Content data-slot="dialog-content" className={cn(
        'fixed top-1/2 left-1/2 z-50 w-[calc(100%-32px)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-xl border border-line bg-panel p-5 text-text outline-none',
        'shadow-[0_24px_48px_-12px_rgba(0,0,0,0.35)] data-[state=open]:animate-pop-in', className)} {...props} />
    </DialogPrimitive.Portal>
  );
}
export function DialogTitle({className, ...props}: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return <DialogPrimitive.Title data-slot="dialog-title" className={cn('text-base font-bold', className)} {...props} />;
}
export function DialogDescription({className, ...props}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return <DialogPrimitive.Description data-slot="dialog-description" className={cn('text-[13px] leading-relaxed text-muted', className)} {...props} />;
}

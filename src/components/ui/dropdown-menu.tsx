import * as React from 'react';
import {DropdownMenu as MenuPrimitive} from 'radix-ui';
import {cn} from '../../lib/utils';

/* DropdownMenu (Radix UI), as shadcn/ui builds it (UniStock), in this app's colours and motion. */
export const DropdownMenu = (props: React.ComponentProps<typeof MenuPrimitive.Root>) => <MenuPrimitive.Root data-slot="dropdown-menu" {...props} />;
export const DropdownMenuTrigger = (props: React.ComponentProps<typeof MenuPrimitive.Trigger>) => <MenuPrimitive.Trigger data-slot="dropdown-menu-trigger" {...props} />;

export function DropdownMenuContent({className, sideOffset = 4, align = 'end', ...props}: React.ComponentProps<typeof MenuPrimitive.Content>) {
  return (
    <MenuPrimitive.Portal>
      <MenuPrimitive.Content data-slot="dropdown-menu-content" sideOffset={sideOffset} align={align} className={cn(
        'z-50 min-w-[200px] origin-(--radix-dropdown-menu-content-transform-origin) overflow-hidden rounded-lg border border-line bg-panel p-1 text-[13px] text-text',
        'shadow-[0_12px_32px_-8px_rgba(0,0,0,0.3)] data-[state=open]:animate-pop-in', className)} {...props} />
    </MenuPrimitive.Portal>
  );
}

export function DropdownMenuItem({className, ...props}: React.ComponentProps<typeof MenuPrimitive.Item>) {
  return <MenuPrimitive.Item data-slot="dropdown-menu-item" className={cn(
    'relative flex cursor-default flex-col items-start rounded-md px-2.5 py-2 outline-none select-none data-[highlighted]:bg-ground data-[disabled]:pointer-events-none data-[disabled]:opacity-40', className)} {...props} />;
}

export const DropdownMenuSeparator = ({className, ...props}: React.ComponentProps<typeof MenuPrimitive.Separator>) =>
  <MenuPrimitive.Separator className={cn('-mx-1 my-1 h-px bg-line', className)} {...props} />;

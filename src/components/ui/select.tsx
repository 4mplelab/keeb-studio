import * as React from 'react';
import {Select as SelectPrimitive} from 'radix-ui';
import {cn} from '../../lib/utils';

/*
 * Select (Radix UI), as shadcn/ui builds it (UniStock, LegiCap Studio), in this app's colours and motion. The open
 * list is drawn by the app, not the OS, so it matches the rest of the page. Icons inline (this app uses MDI, not lucide).
 */
const Chevron = ({up}: {up?: boolean}) => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={up ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'} />
  </svg>
);
const Check = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
);

export const Select = (props: React.ComponentProps<typeof SelectPrimitive.Root>) => <SelectPrimitive.Root data-slot="select" {...props} />;
export const SelectValue = (props: React.ComponentProps<typeof SelectPrimitive.Value>) => <SelectPrimitive.Value data-slot="select-value" {...props} />;

export function SelectTrigger({className, children, ...props}: React.ComponentProps<typeof SelectPrimitive.Trigger>) {
  return (
    <SelectPrimitive.Trigger data-slot="select-trigger" className={cn(
      'flex h-8 w-fit items-center justify-between gap-2 rounded-md border border-line bg-panel px-2.5 text-left text-[13px] whitespace-nowrap',
      'shadow-[0_1px_2px_rgba(0,0,0,0.05)] outline-none hover:border-text/40 data-[state=open]:border-text/60 disabled:cursor-not-allowed disabled:opacity-50',
      '*:data-[slot=select-value]:truncate', className)} {...props}>
      {children}
      <SelectPrimitive.Icon className="shrink-0 text-muted"><Chevron /></SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  );
}

export function SelectContent({className, children, position = 'popper', ...props}: React.ComponentProps<typeof SelectPrimitive.Content>) {
  return (
    <SelectPrimitive.Portal>
      <SelectPrimitive.Content data-slot="select-content" position={position} sideOffset={4} className={cn(
        'relative z-50 max-h-(--radix-select-content-available-height) min-w-(--radix-select-trigger-width) origin-(--radix-select-content-transform-origin)',
        'overflow-hidden rounded-lg border border-line bg-panel text-text shadow-[0_12px_32px_-8px_rgba(0,0,0,0.3)] data-[state=open]:animate-pop-in', className)} {...props}>
        <SelectPrimitive.ScrollUpButton className="flex items-center justify-center py-1 text-muted"><Chevron up /></SelectPrimitive.ScrollUpButton>
        <SelectPrimitive.Viewport className="max-h-[min(60vh,360px)] p-1">{children}</SelectPrimitive.Viewport>
        <SelectPrimitive.ScrollDownButton className="flex items-center justify-center py-1 text-muted"><Chevron /></SelectPrimitive.ScrollDownButton>
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  );
}

export function SelectItem({className, children, ...props}: React.ComponentProps<typeof SelectPrimitive.Item>) {
  return (
    <SelectPrimitive.Item data-slot="select-item" className={cn(
      'relative flex w-full cursor-default items-center rounded-md py-1.5 pr-8 pl-2.5 text-[13px] outline-none select-none',
      'data-[highlighted]:bg-ground data-[state=checked]:font-medium data-[disabled]:pointer-events-none data-[disabled]:opacity-50', className)} {...props}>
      <span className="absolute right-2 flex items-center justify-center"><SelectPrimitive.ItemIndicator><Check /></SelectPrimitive.ItemIndicator></span>
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
    </SelectPrimitive.Item>
  );
}

export const SelectSeparator = ({className, ...props}: React.ComponentProps<typeof SelectPrimitive.Separator>) =>
  <SelectPrimitive.Separator className={cn('-mx-1 my-1 h-px bg-line', className)} {...props} />;

/**
 * The usual case in one piece: a value and its choices ([value, label]); values may be numbers. For a field that
 * should fill its cell, pass className="w-full".
 */
export function Pick<T extends string | number>({value, options, onPick, label, className, disabled}: {
  value: T; options: (readonly [T, React.ReactNode])[]; onPick: (v: T) => void; label: string; className?: string; disabled?: boolean;
}) {
  const key = (v: T) => String(v);
  return (
    <Select value={key(value)} disabled={disabled} onValueChange={s => { const v = options.find(([o]) => key(o) === s)?.[0]; if (v !== undefined && v !== value) onPick(v); }}>
      <SelectTrigger aria-label={label} className={className}><SelectValue /></SelectTrigger>
      <SelectContent>{options.map(([v, text]) => <SelectItem key={key(v)} value={key(v)}>{text}</SelectItem>)}</SelectContent>
    </Select>
  );
}

import {clsx, type ClassValue} from 'clsx';
import {twMerge} from 'tailwind-merge';

/** Class names joined, later Tailwind classes winning over earlier ones (as in shadcn/ui, UniStock, LegiCap Studio). */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

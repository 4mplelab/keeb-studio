import {fwNotOut, fwSince, keyboardName, openFirmware, type FwFeature} from '../lib/fw-since';
import {t} from '../lib/i18n';
import {Tip} from './ui/tooltip';

/**
 * A feature this firmware does not have yet: the version it comes with, as a blue chip with an update arrow (blue:
 * a step the user can take, not an error). Pointing at it says so; pressing it opens 本体 to update. Nothing when the
 * version is not known for this keyboard.
 */
export function FwChip({feature}: {feature: FwFeature}) {
  const v = fwSince(feature);
  if (!v) return null;
  const note = fwNotOut(feature) ? t`${keyboardName()} の FW ${v}（次の版）から使えます` : t`${keyboardName()} の FW ${v} から使えます。押すと FW の更新へ`;
  return (
    <Tip label={note}>
      <button onClick={openFirmware} aria-label={note}
        className="inline-flex h-[22px] flex-none items-center gap-1 rounded-full border border-[var(--state-on)] bg-[color-mix(in_srgb,var(--state-on)_10%,var(--panel))] px-2 text-[11px] font-semibold whitespace-nowrap text-[var(--state-on)] hover:bg-[color-mix(in_srgb,var(--state-on)_18%,var(--panel))]">
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 19V5" /><path d="M6 11l6-6 6 6" /></svg>
        {v}
      </button>
    </Tip>
  );
}

/**
 * A whole feature this firmware does not have: 「この FW では使えません」 and the version chip. Where the version is not
 * known (a keyboard not in the table), the plain note as before.
 */
export function NeedsFw({feature, what, fallback, className = 'text-help leading-relaxed text-muted'}: {feature: FwFeature; what?: string; fallback: string; className?: string}) {
  if (!fwSince(feature)) return <span className={className}>{fallback}</span>;
  return <span className={`inline-flex flex-wrap items-center gap-2 ${className}`}>{what ?? t('この FW では使えません。')}<FwChip feature={feature} /></span>;
}

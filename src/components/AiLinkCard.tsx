import {useState} from 'react';
import {t} from '../lib/i18n';
import {mcpUrl, newKey, reconnectAiLink, remoteAvailable, updateAiSettings, useAiLink, type AiStatus, type AiTarget} from '../lib/ai-link';
import {Btn, Card, Choice} from './SettingsPages';
import {Checkbox} from './ui/checkbox';
import {Label} from './ui/info';
import {ExternalIcon} from './ExternalIcon';

const DOC = 'https://github.com/4mplelab/keeb-studio/blob/main/docs/ai.md';

/** AI とつなぐ (lib/ai-link): an AI reads the keyboard through a relay. Kept in this browser. */
export function AiLinkCard() {
  const {settings: s, status} = useAiLink();
  const [copied, setCopied] = useState(false);
  const url = mcpUrl(s);
  const copy = () => { void navigator.clipboard.writeText(url).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }); };
  const targets: [AiTarget, string][] = [...(remoteAvailable ? [['remote', t('インターネット経由')] as [AiTarget, string]] : []), ['local', t('このパソコンの中継')]];
  return (
    <Card title={t('AI とつなぐ')} info={<>{t('AI（Claude など）が、このページでつないだキーボードのキーマップや設定を、読んだり変えたりできるようにします（MCP）。')}<br />{t('AI が変えたものは「保存していない変更」に入ります。キーボードに保存されるのは、「キーボードに保存」を押したときだけです。')}<br />{t('使えるのは、このページを開いて、キーボードをつないでいる間だけです。キーマップを読んだり変えたりするには、ロックの解除が要ります。')}</>}>
      <div className="grid grid-cols-[180px_minmax(0,1fr)] items-start gap-x-5 gap-y-4 text-sm max-sm:grid-cols-1">
        <Label>{t('AI から使う')}</Label>
        <span className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-[13px]"><Checkbox checked={s.on} onCheckedChange={v => updateAiSettings({on: v === true})} />{t('AI とつなぐ')}</label>
          {s.on && <StatusChip status={status} local={s.target === 'local'} />}
        </span>

        <Label info={t('インターネット経由は、4mple Lab の中継（Cloudflare）を通ります。中継はやり取りを渡すだけで、キーマップを保存しません。利用量の制限があり、一時的に使えなくなることがあります。このパソコンの中継は、外にキーマップを出しませんが、中継を起動しておく必要があります。')}>{t('つなぎ先')}</Label>
        <Choice label={t('つなぎ先')} value={s.target} options={targets} onPick={target => updateAiSettings({target})} />

        <Label info={t('AI の設定（Claude ならコネクタ、Claude Code なら claude mcp add）に、この URL を入れます。')}>{t('AI に入れる URL')}</Label>
        <span className="flex flex-col gap-2">
          <span className="flex items-center gap-2">
            <input readOnly value={url} aria-label={t('AI に入れる URL')} onFocus={e => e.currentTarget.select()}
              className="min-w-0 flex-1 rounded-md border border-line bg-panel px-2 py-1.5 font-mono text-[12px]" />
            <Btn onClick={copy}>{copied ? t('コピーしました') : t('コピー')}</Btn>
          </span>
          {s.target === 'remote'
            ? <span className="text-help leading-relaxed text-warn">{t('この URL を知っている人は、このページを開いている間、キーボードの情報を読んだり、設定を変えたりできます。人に見せないでください。')}</span>
            : <span className="text-help leading-relaxed text-muted">{t('はじめてつなぐとき、Chrome が「ローカルネットワークへのアクセス」の許可を求めます。許可してください。')}<br />
                <a href={DOC} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:underline">{t('中継の起動のしかた')}<ExternalIcon /></a></span>}
        </span>
      </div>
      {s.target === 'remote' && (
        <details className="mt-1 text-[13px]">
          <summary className="cursor-pointer text-muted">{t('URL を作り直す')}</summary>
          <div className="mt-3 flex flex-col gap-2 pl-4">
            <span className="text-help leading-relaxed text-muted">{t('URL を人に見られたときに使います。前の URL は使えなくなるので、AI の設定も入れ直してください。')}</span>
            <Btn danger onClick={() => updateAiSettings({key: newKey()})}>{t('URL を作り直す')}</Btn>
          </div>
        </details>
      )}
    </Card>
  );
}

function StatusChip({status, local}: {status: AiStatus; local: boolean}) {
  switch (status.state) {
    case 'connected': return <span className="chip chip-ok">{t('つながっています')}</span>;
    case 'retrying': return <span className="chip chip-warn">{local ? t('このパソコンの中継が見つかりません') : t('中継につながりません')}</span>;
    case 'replaced': return <span className="flex items-center gap-2"><span className="chip chip-muted">{t('別のタブで使っています')}</span><Btn onClick={reconnectAiLink}>{t('このタブでつなぐ')}</Btn></span>;
    case 'connecting': return <span className="chip chip-muted">{t('つないでいます…')}</span>;
    default: return null;
  }
}

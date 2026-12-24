import {useState} from 'react';
import {t} from '../lib/i18n';
import {LOCAL_PORT, mcpUrl, newKey, reconnectAiLink, remoteAvailable, updateAiSettings, useAiLink, type AiStatus, type AiTarget} from '../lib/ai-link';
import {Btn, Card, Choice} from './SettingsPages';
import {Checkbox} from './ui/checkbox';
import {Label} from './ui/info';
import {ExternalIcon} from './ExternalIcon';

const DOC = 'https://github.com/4mplelab/keeb-studio/blob/main/docs/ai.md';

/** AI とつなぐ (lib/ai-link): an AI reads the keyboard through a relay. Kept in this browser. */
export function AiLinkCard() {
  const {settings: s, status} = useAiLink();
  const url = mcpUrl(s);
  const targets: [AiTarget, string][] = [...(remoteAvailable ? [['remote', t('インターネット経由')] as [AiTarget, string]] : []), ['local', t('このパソコンの中継')]];
  return (
    <Card title={t('AI とつなぐ')} info={<>{t('AI（Claude など）が、このページでつないだキーボードのキーマップや設定を、読んだり変えたりできるようにします（MCP）。')}<br />{t('AI が変えたものは「保存していない変更」に入ります。キーボードに保存されるのは、「キーボードに保存」を押したときだけです。')}<br />{t('使えるのは、このページを開いて、キーボードをつないでいる間だけです。キーマップを読んだり変えたりするには、ロックの解除が要ります。')}</>}>
      <div className="grid grid-cols-[180px_minmax(0,1fr)] items-start gap-x-5 gap-y-4 text-sm max-sm:grid-cols-1">
        <Label>{t('AI から使う')}</Label>
        <span className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-[13px]"><Checkbox checked={s.on} onCheckedChange={v => updateAiSettings({on: v === true})} />{t('AI とつなぐ')}</label>
          {s.on && <StatusChip status={status} local={s.target === 'local'} />}
        </span>

        <Label info={t('インターネット経由は、4mple Lab の中継（Cloudflare）を通ります。中継はやり取りを渡すだけで、キーマップを保存しません。利用量の制限があり、一時的に使えなくなることがあります。このパソコンの中継は、4mple Lab の中継を通しません。登録した AI を開いている間だけ動きます。')}>{t('つなぎ先')}</Label>
        <Choice label={t('つなぎ先')} value={s.target} options={targets} onPick={target => updateAiSettings({target})} />

        {s.target === 'remote' ? <>
          <Label info={t('AI の設定（Claude ならコネクタ、Claude Code なら claude mcp add）に、この URL を入れます。')}>{t('AI に入れる URL')}</Label>
          <span className="flex flex-col gap-2">
            <span className="flex items-center gap-2">
              <input readOnly value={url} aria-label={t('AI に入れる URL')} onFocus={e => e.currentTarget.select()}
                className="min-w-0 flex-1 rounded-md border border-line bg-panel px-2 py-1.5 font-mono text-[12px]" />
              <CopyButton key={url} text={url} />
            </span>
            <span className="text-help leading-relaxed text-warn">{t('この URL を知っている人は、このページを開いている間、キーボードの情報を読んだり、設定を変えたりできます。人に見せないでください。')}</span>
          </span>
        </> : <RegisterRelay port={s.port} />}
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

function CopyButton({text}: {text: string}) {
  const [copied, setCopied] = useState(false);
  const copy = () => { void navigator.clipboard.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }); };
  return <Btn onClick={copy}>{copied ? t('コピーしました') : t('コピー')}</Btn>;
}

type Client = 'code' | 'desktop' | 'other';

/** The relay on this computer: the AI starts it, so each AI is told the command its own way (no URL to give). */
function RegisterRelay({port}: {port: number}) {
  const [client, setClient] = useState<Client>('code');
  const args = ['-y', '@4mplelab/keeb-studio-mcp', '--stdio', ...(port === LOCAL_PORT ? [] : ['--port', String(port)])], run = `npx ${args.join(' ')}`;
  const how: Record<Client, {text: string; hint: string}> = {
    code: {text: `claude mcp add --scope user keeb-studio -- ${run}`, hint: t('ターミナルで 1 回だけ実行します。')},
    desktop: {
      text: `{\n  "mcpServers": {\n    "keeb-studio": {"command": "npx", "args": ${JSON.stringify(args)}}\n  }\n}`,
      hint: t('Claude Desktop の設定ファイル（claude_desktop_config.json）に入れます。すでに mcpServers があるときは、その中に "keeb-studio" の 1 行だけを足します。'),
    },
    other: {text: run, hint: t('MCP サーバー（stdio）を起動するコマンドとして、AI の設定に登録します。')},
  };
  return <>
    <Label>{t('使う AI')}</Label>
    <Choice label={t('使う AI')} value={client} options={[['code', 'Claude Code'], ['desktop', 'Claude Desktop'], ['other', t('そのほか')]]} onPick={setClient} />

    <Label info={t('中継は AI が起動するので、URL を入れる代わりに、起動のしかたを AI に登録します。Node.js（20 以降）が要ります。')}>{t('AI に登録する内容')}</Label>
    <span className="flex flex-col gap-2">
      <span className="flex items-start gap-2">
        <pre className="min-h-[131px] min-w-0 flex-1 rounded-md border border-line bg-panel px-2 py-1.5 font-mono text-[12px] leading-relaxed break-all whitespace-pre-wrap select-all">{how[client].text}</pre>
        <CopyButton key={client} text={how[client].text} />
      </span>
      <span className="min-h-[2lh] text-help leading-relaxed text-muted">{how[client].hint}</span>
      <span className="text-help leading-relaxed text-muted">{t('中継は、登録した AI を開いている間だけ動きます。登録したら、AI を開き直してください。')}<br />
        {t('はじめてつなぐとき、Chrome が「ローカルネットワークへのアクセス」の許可を求めます。許可してください。')}<br />
        <a href={DOC} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:underline">{t('くわしい使い方（GitHub）')}<ExternalIcon /></a></span>
    </span>
  </>;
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

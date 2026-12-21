import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Bug } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogTrigger, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';

type Screenshot = { mime: 'image/png' | 'image/jpeg'; content: string; preview: string };
const MAX_IMAGE = 1536 * 1024;
const SUPPORT = 'info@convertmyfilepro.com';

async function prepareScreenshot(file: File): Promise<Screenshot> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024) throw new Error();
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  try {
    const ratio = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
    canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error();
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    // Re-encode locally; original file name and image metadata are not sent.
    const encode = (mime: string, quality?: number) => new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error()), mime, quality));
    let blob = await encode('image/png');
    if (blob.size > MAX_IMAGE) blob = await encode('image/jpeg', 0.85);
    if (blob.size > MAX_IMAGE) throw new Error();
    const preview = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
    return { mime: blob.type as Screenshot['mime'], content: preview.split(',')[1], preview };
  } finally { bitmap.close(); canvas.width = canvas.height = 0; }
}

export function BugReport({ className }: { className?: string }) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const [image, setImage] = useState<Screenshot | null>(null);
  const [consent, setConsent] = useState(false);
  const [marketingConsent, setMarketingConsent] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const page = window.location.pathname;
  const language = i18n.resolvedLanguage === 'es' ? 'es' : 'en';
  const validMessage = message.trim().length >= 5;
  const validEmail = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email.trim()) && email.trim().length <= 254;
  const missing = !validMessage ? 'messageRequired' : !validEmail ? 'emailRequired' : !consent ? 'consentRequired' : '';
  const reset = () => { setMessage(''); setEmail(''); setImage(null); setConsent(false); setMarketingConsent(false); setError(''); setSent(false); };
  const changeOpen = (next: boolean) => {
    if (sending || preparing) return;
    if (!next) reset();
    setOpen(next);
  };
  const addImage = async (file: File) => {
    if (preparing || sending) return;
    setPreparing(true); setError(''); setConsent(false);
    try { setImage(await prepareScreenshot(file)); }
    catch { setError('imageError'); }
    finally { setPreparing(false); }
  };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (missing || sending || preparing) return;
    setSending(true); setError('');
    try {
      const result = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: message.trim(), email: email.trim(),
          page: /^\/[a-zA-Z0-9/_-]{0,180}$/.test(page) ? page : '/',
          language, consent: true, marketingConsent,
          ...(image ? { screenshot: { mime: image.mime, content: image.content } } : {}) }),
        signal: AbortSignal.timeout(22000),
      });
      const data = await result.json().catch(() => null);
      if (!result.ok || data?.success !== true) { setError(result.status === 429 ? 'rateError' : 'sendError'); return; }
      reset(); setSent(true);
    } catch { setError('sendError'); }
    finally { setSending(false); }
  };
  return <Dialog open={open} onOpenChange={changeOpen}>
    <DialogTrigger asChild>
      <button type="button" className={className || 'inline-flex items-center gap-2 text-sm text-[var(--color-primary)] underline underline-offset-4'}>
        <Bug className="w-4 h-4 shrink-0" aria-hidden="true" />{t('feedback.trigger')}
      </button>
    </DialogTrigger>
    <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
      <DialogTitle>{t('feedback.title')}</DialogTitle>
      <DialogDescription>{t('feedback.description')}</DialogDescription>
      {sent ? <div className="space-y-4">
        <p role="status" className="text-sm text-green-700 dark:text-green-400">{t('feedback.success')}</p>
        <Button type="button" onClick={() => changeOpen(false)}>{t('feedback.close')}</Button>
      </div> : <form onSubmit={submit} className="space-y-4" onPaste={event => {
        if (sending || preparing) return;
        const item = Array.from(event.clipboardData.items).find(i => i.kind === 'file' && i.type.startsWith('image/'));
        const file = item?.getAsFile();
        if (file) { event.preventDefault(); void addImage(file); }
      }}>
        <label className="block text-sm font-medium">{t('feedback.message')}
          <textarea required minLength={5} maxLength={2000} rows={4} value={message} disabled={sending}
            onChange={event => { setMessage(event.target.value); setConsent(false); }}
            className="mt-1 block w-full rounded-md border bg-background p-2 text-sm font-normal"
            placeholder={t('feedback.placeholder')} />
          <span className="mt-1 block text-xs font-normal text-muted-foreground">{t('feedback.messageHint', { count: message.trim().length })}</span>
        </label>
        <label className="block text-sm font-medium">{t('feedback.email')}
          <input type="email" required autoComplete="email" maxLength={254} value={email} disabled={sending}
            onChange={event => { setEmail(event.target.value); setConsent(false); setMarketingConsent(false); }}
            className="mt-1 block w-full rounded-md border bg-background p-2 text-sm font-normal" />
        </label>
        <label className="block text-sm font-medium">{t('feedback.screenshot')}
          <input type="file" accept="image/png,image/jpeg,image/webp" disabled={sending || preparing}
            className="mt-1 block w-full text-sm font-normal"
            onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void addImage(file); }} />
        </label>
        <p className="text-xs text-muted-foreground">{t('feedback.paste')}</p>
        {preparing && <p role="status" className="text-sm">{t('feedback.preparing')}</p>}
        {image && <div className="space-y-2 rounded-md border p-2">
          <img src={image.preview} alt={t('feedback.preview')} className="max-h-40 w-full object-contain" />
          <Button type="button" variant="outline" size="sm" disabled={sending || preparing}
            onClick={() => { setImage(null); setConsent(false); }}>{t('feedback.remove')}</Button>
        </div>}
        <p className="text-xs text-muted-foreground break-all">{t('feedback.page')}: {page}</p>
        <label className="flex items-start gap-2 text-xs">
          <input type="checkbox" required checked={consent} disabled={sending || preparing}
            onChange={event => setConsent(event.target.checked)} className="mt-0.5 shrink-0" />
          <span>{t('feedback.consent')} <a href="/privacy" target="_blank" rel="noopener noreferrer" className="underline">{t('footer.privacy')}</a></span>
        </label>
        <label className="flex items-start gap-2 text-xs">
          <input type="checkbox" checked={marketingConsent} disabled={sending || preparing}
            onChange={event => setMarketingConsent(event.target.checked)} className="mt-0.5 shrink-0" />
          <span>{t('feedback.marketing')}</span>
        </label>
        {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{t('feedback.' + error)}
          {error === 'sendError' && <> <a href={'mailto:' + SUPPORT} className="underline">{SUPPORT}</a></>}
        </p>}
        {missing && <p role="status" className="text-xs text-muted-foreground">{t('feedback.' + missing)}</p>}
        <Button type="submit" className="w-full" disabled={Boolean(missing) || sending || preparing}>
          {t(sending ? 'feedback.sending' : 'feedback.send')}
        </Button>
      </form>}
    </DialogContent>
  </Dialog>;
}

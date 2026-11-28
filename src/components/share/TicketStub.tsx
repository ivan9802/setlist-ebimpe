// Souche de billet avec le code public (DA §7.5, maquette 06) : « CODE », le code en grand, un
// pointillé de découpe, puis « Copier ». Le code s'écrit en caractères sans ambiguïté (RG-VAL-08).
import { cx } from '../../lib/cx.ts'
import { t } from '../../lib/messages.fr.ts'

type Props = {
  code: string
  onCopy: () => void
  className?: string
}

export function TicketStub({ code, onCopy, className }: Props) {
  return (
    <div className={cx('paper flex items-stretch', className)}>
      <div className="flex-1 px-4 py-3">
        <p className="text-[0.625rem] leading-none font-semibold tracking-[0.08em] text-ink/70 uppercase">
          {t.confirmation.codeLabel}
        </p>
        <p className="mt-1.5 font-display text-[1.75rem] leading-none font-black tracking-[0.04em]">
          {code}
        </p>
      </div>
      <div className="flex items-center border-l-2 border-dashed border-ink/80 px-3.5">
        <button
          type="button"
          onClick={onCopy}
          aria-label={t.confirmation.copyCodeLabel(code)}
          className="min-h-11 text-[0.875rem] font-semibold text-signal-ink underline underline-offset-4"
        >
          {t.confirmation.copyCode}
        </button>
      </div>
    </div>
  )
}

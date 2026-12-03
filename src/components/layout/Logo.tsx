export function Logo({ compact }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className="grid size-8 place-items-center rounded-[10px] bg-accent text-accent-fg shadow-[0_0_0_1px_rgb(255_255_255/0.12)_inset]">
        <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M12 7.5V12l3 2" />
        </svg>
      </div>
      {!compact && (
        <div className="leading-tight">
          <p className="text-[14px] font-semibold tracking-tight">WorkTime</p>
          <p className="text-[11px] text-muted">Облік часу і зарплати</p>
        </div>
      )}
    </div>
  )
}

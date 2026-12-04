import { cn } from '../ui/cn'

/** Typographic brand mark: "WorkTime" in a gold script. `compact` shows the monogram only. */
export function Logo({ compact, className }: { compact?: boolean; className?: string }) {
  if (compact) {
    return (
      <span className={cn('font-script block w-full text-center text-[30px] leading-none text-gold select-none', className)} aria-label="WorkTime">
        W
      </span>
    )
  }
  return (
    <span className={cn('font-script inline-block pt-1 text-[32px] leading-none text-gold select-none', className)} aria-label="WorkTime">
      WorkTime
    </span>
  )
}

import { forwardRef, useId, useState, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { ChevronDown, Eye, EyeOff } from 'lucide-react'
import { cn } from './cn'

const control =
  'w-full rounded-md border bg-surface-2 px-3 text-[15px] text-fg placeholder:text-faint transition-colors outline-none sm:text-sm ' +
  'border-line-strong hover:border-[color:var(--faint)] focus:border-accent focus:ring-2 focus:ring-accent-soft disabled:opacity-60'

interface FieldShellProps {
  label?: string
  hint?: ReactNode
  error?: string
  id: string
  children: ReactNode
  className?: string
  required?: boolean
}

function FieldShell({ label, hint, error, id, children, className, required }: FieldShellProps) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      {label && (
        <label htmlFor={id} className="text-[13px] font-medium text-muted">
          {label}
          {required && <span className="ml-0.5 text-accent">*</span>}
        </label>
      )}
      {children}
      {error ? (
        <p id={`${id}-err`} role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-faint">{hint}</p>
      ) : null}
    </div>
  )
}

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string
  hint?: ReactNode
  error?: string
  suffix?: ReactNode
  containerClassName?: string
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, hint, error, suffix, className, containerClassName, id, required, ...rest },
  ref,
) {
  const auto = useId()
  const fid = id ?? auto
  return (
    <FieldShell label={label} hint={hint} error={error} id={fid} className={containerClassName} required={required}>
      <div className="relative">
        <input
          ref={ref}
          id={fid}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${fid}-err` : undefined}
          required={required}
          className={cn(control, 'h-10', error && 'border-danger focus:border-danger focus:ring-danger-soft', suffix ? 'pr-12' : '', className)}
          {...rest}
        />
        {suffix && <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-faint">{suffix}</span>}
      </div>
    </FieldShell>
  )
})

type PasswordInputProps = Omit<InputProps, 'type' | 'suffix'>

/**
 * Password field with a show/hide toggle. It stays a native input, so paste, copy,
 * keyboard shortcuts, autofill and password managers all keep working.
 */
export const PasswordInput = forwardRef<HTMLInputElement, PasswordInputProps>(function PasswordInput(
  { label, hint, error, className, containerClassName, id, required, placeholder, ...rest },
  ref,
) {
  const auto = useId()
  const fid = id ?? auto
  const [visible, setVisible] = useState(false)
  return (
    <FieldShell label={label} hint={hint} error={error} id={fid} className={containerClassName} required={required}>
      <div className="relative">
        <input
          ref={ref}
          id={fid}
          type={visible ? 'text' : 'password'}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${fid}-err` : undefined}
          required={required}
          placeholder={placeholder ?? ' '}
          spellCheck={false}
          autoCapitalize="none"
          autoCorrect="off"
          className={cn(control, 'h-10 pr-11', !visible && 'pw-masked', error && 'border-danger focus:border-danger focus:ring-danger-soft', className)}
          {...rest}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          className="absolute inset-y-0 right-0 grid w-10 place-items-center rounded-r-md text-faint hover:text-fg focus-visible:text-fg focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
          aria-label={visible ? 'Сховати пароль' : 'Показати пароль'}
          aria-pressed={visible}
          aria-controls={fid}
          title={visible ? 'Сховати пароль' : 'Показати пароль'}
        >
          {visible ? <EyeOff className="size-[17px]" /> : <Eye className="size-[17px]" />}
        </button>
      </div>
    </FieldShell>
  )
})

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string
  hint?: ReactNode
  error?: string
  containerClassName?: string
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { label, hint, error, className, containerClassName, id, children, required, ...rest },
  ref,
) {
  const auto = useId()
  const fid = id ?? auto
  return (
    <FieldShell label={label} hint={hint} error={error} id={fid} className={containerClassName} required={required}>
      <div className="relative">
        <select
          ref={ref}
          id={fid}
          required={required}
          aria-invalid={error ? true : undefined}
          className={cn(control, 'h-10 cursor-pointer appearance-none pr-9', error && 'border-danger', className)}
          {...rest}
        >
          {children}
        </select>
        <ChevronDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-faint" />
      </div>
    </FieldShell>
  )
})

interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string
  hint?: ReactNode
  error?: string
  containerClassName?: string
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { label, hint, error, className, containerClassName, id, ...rest },
  ref,
) {
  const auto = useId()
  const fid = id ?? auto
  return (
    <FieldShell label={label} hint={hint} error={error} id={fid} className={containerClassName}>
      <textarea ref={ref} id={fid} className={cn(control, 'min-h-20 resize-y py-2.5', className)} {...rest} />
    </FieldShell>
  )
})

interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: ReactNode
  hint?: ReactNode
}

/** Native checkbox with label and optional hint. */
export function Checkbox({ label, hint, className, id, ...rest }: CheckboxProps) {
  const auto = useId()
  const fid = id ?? auto
  return (
    <div className={cn('flex items-start gap-2.5', className)}>
      <input id={fid} type="checkbox" className="mt-0.5 size-4 shrink-0 cursor-pointer rounded-sm accent-[color:var(--accent)]" {...rest} />
      <label htmlFor={fid} className="cursor-pointer text-sm leading-5">
        {label}
        {hint && <span className="block text-xs text-faint">{hint}</span>}
      </label>
    </div>
  )
}

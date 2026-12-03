import { useState, type FormEvent } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { MailCheck } from 'lucide-react'
import { AuthLayout } from './AuthLayout'
import { Input } from '../../components/ui/Field'
import { Button } from '../../components/ui/Button'
import { useAuth } from '../../context/AuthContext'

export default function Register() {
  const { signUp, user } = useAuth()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [password2, setPassword2] = useState('')
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)

  if (user) return <Navigate to="/" replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    if (password.length < 8) return setError('Пароль має містити щонайменше 8 символів')
    if (password !== password2) return setError('Паролі не збігаються')
    setError(undefined)
    setBusy(true)
    try {
      const { needsConfirmation } = await signUp(email, password, name)
      if (needsConfirmation) setSent(true)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  if (sent) {
    return (
      <AuthLayout title="Перевірте пошту" footer={<Link to="/login" className="font-medium text-accent hover:underline">До входу</Link>}>
        <div className="flex flex-col items-center gap-3 text-center">
          <MailCheck className="size-10 text-success" />
          <p className="text-sm text-muted">
            Ми надіслали лист на <span className="text-fg">{email}</span>. Перейдіть за посиланням у листі, щоб підтвердити email, а потім увійдіть.
          </p>
        </div>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout
      title="Реєстрація"
      subtitle="Дані зберігаються у вашому захищеному акаунті"
      footer={
        <>
          Вже є акаунт?{' '}
          <Link to="/login" className="font-medium text-accent hover:underline">
            Увійти
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="grid gap-4">
        <Input label="Ім'я" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
        <Input label="Email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <Input label="Пароль" type="password" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} hint="Мінімум 8 символів" />
        <Input label="Повторіть пароль" type="password" autoComplete="new-password" required value={password2} onChange={(e) => setPassword2(e.target.value)} />
        {error && (
          <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
            {error}
          </p>
        )}
        <Button type="submit" size="lg" loading={busy} className="mt-1 w-full">
          Створити акаунт
        </Button>
      </form>
    </AuthLayout>
  )
}

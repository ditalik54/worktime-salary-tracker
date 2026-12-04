import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { AuthLayout } from './AuthLayout'
import { Input, PasswordInput } from '../../components/ui/Field'
import { Button } from '../../components/ui/Button'
import { useAuth } from '../../context/AuthContext'

export default function Login() {
  const { signIn, user } = useAuth()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const from = (location.state as { from?: string } | null)?.from ?? '/'

  if (user) return <Navigate to={from} replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    setError(undefined)
    setBusy(true)
    try {
      await signIn(email, password)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthLayout
      title="Вхід"
      subtitle="Облік робочого часу та зарплати"
      footer={
        <>
          Немає акаунта?{' '}
          <Link to="/register" className="font-medium text-accent hover:underline">
            Зареєструватися
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="grid gap-4">
        <Input label="Email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <PasswordInput label="Пароль" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        {error && (
          <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
            {error}
          </p>
        )}
        <Button type="submit" size="lg" loading={busy} className="mt-1 w-full">
          Увійти
        </Button>
        <Link to="/forgot-password" className="text-center text-sm text-muted hover:text-fg">
          Забули пароль?
        </Link>
      </form>
    </AuthLayout>
  )
}

import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { AuthLayout } from './AuthLayout'
import { Input } from '../../components/ui/Field'
import { Button } from '../../components/ui/Button'
import { useAuth } from '../../context/AuthContext'

export default function ForgotPassword() {
  const { sendPasswordReset } = useAuth()
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError(undefined)
    try {
      await sendPasswordReset(email)
      setSent(true)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthLayout
      title="Відновлення пароля"
      subtitle={sent ? undefined : 'Надішлемо посилання для встановлення нового пароля'}
      footer={<Link to="/login" className="font-medium text-accent hover:underline">Повернутися до входу</Link>}
    >
      {sent ? (
        <p className="text-sm text-muted">
          Якщо акаунт з адресою <span className="text-fg">{email}</span> існує, лист із посиланням уже в дорозі. Перевірте також папку «Спам».
        </p>
      ) : (
        <form onSubmit={submit} className="grid gap-4">
          <Input label="Email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          {error && <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>}
          <Button type="submit" size="lg" loading={busy} className="w-full">
            Надіслати посилання
          </Button>
        </form>
      )}
    </AuthLayout>
  )
}

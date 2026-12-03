import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AuthLayout } from './AuthLayout'
import { Input } from '../../components/ui/Field'
import { Button } from '../../components/ui/Button'
import { Spinner } from '../../components/ui/Feedback'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'

/** Target of the password-recovery email link. Supabase signs the user in with a recovery session. */
export default function ResetPassword() {
  const { updatePassword, user, loading } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (pw.length < 8) return setError('Мінімум 8 символів')
    if (pw !== pw2) return setError('Паролі не збігаються')
    setBusy(true)
    setError(undefined)
    try {
      await updatePassword(pw)
      toast.success('Пароль змінено')
      navigate('/', { replace: true })
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  if (loading) return <div className="grid min-h-dvh place-items-center"><Spinner /></div>

  if (!user) {
    return (
      <AuthLayout title="Посилання недійсне" footer={<Link to="/forgot-password" className="font-medium text-accent hover:underline">Надіслати нове посилання</Link>}>
        <p className="text-sm text-muted">Посилання для відновлення пароля застаріло або вже використане.</p>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout title="Новий пароль" subtitle={user.email}>
      <form onSubmit={submit} className="grid gap-4">
        <Input label="Новий пароль" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
        <Input label="Повторіть пароль" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
        {error && <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>}
        <Button type="submit" size="lg" loading={busy} className="w-full">
          Зберегти пароль
        </Button>
      </form>
    </AuthLayout>
  )
}

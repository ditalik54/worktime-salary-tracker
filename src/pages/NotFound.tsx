import { Link } from 'react-router-dom'
import { Button } from '../components/ui/Button'

export default function NotFound() {
  return (
    <div className="grid min-h-[60dvh] place-items-center text-center">
      <div>
        <p className="text-5xl font-semibold tracking-tight text-faint">404</p>
        <p className="mt-3 text-sm text-muted">Сторінку не знайдено</p>
        <Link to="/" className="mt-6 inline-block">
          <Button variant="secondary">На головну</Button>
        </Link>
      </div>
    </div>
  )
}

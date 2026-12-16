import { isOffline } from '../lib/supabase'
/** Turn Supabase / network errors into clear Ukrainian messages. */
export class AppError extends Error {
  constructor(message: string, cause?: unknown) {
    super(message, { cause })
    this.name = 'AppError'
  }
}

interface MaybePgError {
  message?: string
  code?: string
  details?: string
  status?: number
}

export function toAppError(err: unknown, fallback = 'Не вдалося виконати операцію'): AppError {
  if (err instanceof AppError) return err
  const e = (err ?? {}) as MaybePgError
  const msg = e.message ?? ''
  if (!isOffline && (/Failed to fetch|NetworkError|Load failed|fetch failed/i.test(msg) || (typeof navigator !== 'undefined' && !navigator.onLine))) {
    return new AppError("Немає з'єднання з базою даних. Перевірте інтернет і спробуйте ще раз. Дані НЕ збережено.", err)
  }
  if (/Invalid login credentials/i.test(msg)) return new AppError('Невірний email або пароль', err)
  if (/Email not confirmed/i.test(msg)) return new AppError('Email ще не підтверджено. Перевірте пошту.', err)
  if (/User already registered/i.test(msg)) return new AppError('Користувач з таким email вже існує', err)
  if (/Password should be at least/i.test(msg)) return new AppError('Пароль занадто короткий (мінімум 8 символів)', err)
  if (/rate limit/i.test(msg)) return new AppError('Забагато спроб. Зачекайте кілька хвилин.', err)
  if (/JWT|session/i.test(msg) && /expired|invalid|missing/i.test(msg)) return new AppError('Сесія завершилась. Увійдіть знову.', err)
  switch (e.code) {
    case '23503':
      return new AppError("Запис пов'язаний з іншими даними і не може бути видалений. Заархівуйте об'єкт замість видалення.", err)
    case '23505':
      return new AppError(/work_entries_one_per_day|work_entries_one_per_day_object/.test(msg) ? 'На цей день на цьому об\'єкті години вже записано. Відредагуйте той запис.' : 'Такий запис вже існує', err)
    case '23514':
      return new AppError(msg.includes('Finalized') ? 'Закритий період не можна змінити — спершу відкрийте його.' : 'Дані не пройшли перевірку бази даних', err)
    case '23P01':
      return new AppError('Період перетинається з іншим періодом', err)
    case '42501':
      return new AppError('Немає доступу до цих даних', err)
    case 'PGRST301':
      return new AppError('Сесія завершилась. Увійдіть знову.', err)
  }
  return new AppError(msg ? `${fallback}: ${msg}` : fallback, err)
}

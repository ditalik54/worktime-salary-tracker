import { BarChart3, Building2, Clock, LayoutDashboard, Settings, Wallet, Receipt, type LucideIcon } from 'lucide-react'

export interface NavItem {
  to: string
  label: string
  short: string
  icon: LucideIcon
}

export const NAV: NavItem[] = [
  { to: '/', label: 'Панель', short: 'Панель', icon: LayoutDashboard },
  { to: '/time', label: 'Робочий час', short: 'Час', icon: Clock },
  { to: '/objects', label: "Об'єкти", short: "Об'єкти", icon: Building2 },
  { to: '/salary', label: 'Зарплата', short: 'Зарплата', icon: Wallet },
  { to: '/statistics', label: 'Статистика', short: 'Статистика', icon: BarChart3 },
  { to: '/payments', label: 'Історія виплат', short: 'Виплати', icon: Receipt },
  { to: '/settings', label: 'Налаштування', short: 'Налашт.', icon: Settings },
]

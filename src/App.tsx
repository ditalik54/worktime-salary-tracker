import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'
import { DataProvider } from './context/DataContext'
import { ThemeProvider } from './context/ThemeContext'
import { ToastProvider } from './context/ToastContext'
import { ProtectedRoute } from './components/ProtectedRoute'
import { AppLayout } from './components/layout/AppLayout'
import { ConfigMissing } from './components/ConfigMissing'
import { Spinner } from './components/ui/Feedback'
import { isSupabaseConfigured } from './lib/supabase'
import Login from './pages/auth/Login'
import Register from './pages/auth/Register'
import ForgotPassword from './pages/auth/ForgotPassword'
import ResetPassword from './pages/auth/ResetPassword'

const Dashboard = lazy(() => import('./pages/Dashboard'))
const WorkTime = lazy(() => import('./pages/WorkTime'))
const Objects = lazy(() => import('./pages/Objects'))
const ObjectDetails = lazy(() => import('./pages/ObjectDetails'))
const Salary = lazy(() => import('./pages/Salary'))
const Statistics = lazy(() => import('./pages/Statistics'))
const Payments = lazy(() => import('./pages/Payments'))
const Settings = lazy(() => import('./pages/Settings'))
const NotFound = lazy(() => import('./pages/NotFound'))

const fallback = (
  <div className="grid min-h-[50dvh] place-items-center">
    <Spinner />
  </div>
)

export function AppRoutes() {
  const { recovery } = useAuth()
  return (
    <Suspense fallback={fallback}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route
          element={
            <ProtectedRoute>
              {recovery ? <Navigate to="/reset-password" replace /> : (
                <DataProvider>
                  <AppLayout />
                </DataProvider>
              )}
            </ProtectedRoute>
          }
        >
          <Route index element={<Dashboard />} />
          <Route path="time" element={<WorkTime />} />
          <Route path="objects" element={<Objects />} />
          <Route path="objects/:id" element={<ObjectDetails />} />
          <Route path="salary" element={<Salary />} />
          <Route path="statistics" element={<Statistics />} />
          <Route path="payments" element={<Payments />} />
          <Route path="settings" element={<Settings />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </Suspense>
  )
}

export default function App() {
  if (!isSupabaseConfigured) {
    return (
      <ThemeProvider>
        <ConfigMissing />
      </ThemeProvider>
    )
  }
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '')}>
            <AppRoutes />
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  )
}

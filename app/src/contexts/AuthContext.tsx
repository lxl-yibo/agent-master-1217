import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { useNavigate } from 'react-router-dom'
import { authService } from '@/services/auth'
import type { AuthMe, AuthUser, RoleBrief } from '@/services/auth'
import { clearAuthStorage, tokenStorage } from '@/services/api/client'

interface AuthContextValue {
  user: AuthUser | null
  roles: RoleBrief[]
  permissions: Set<string>
  loading: boolean
  hasPermission: (code: string) => boolean
  hasAllPermissions: (codes: string[]) => boolean
  hasAnyPermission: (codes: string[]) => boolean
  refresh: () => Promise<void>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

function toAuthUser(me: AuthMe): AuthUser {
  return {
    id: me.id,
    username: me.username,
    email: me.email,
    is_active: me.is_active,
    is_superuser: me.is_superuser,
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate()
  const [user, setUser] = useState<AuthUser | null>(null)
  const [roles, setRoles] = useState<RoleBrief[]>([])
  const [permissions, setPermissions] = useState<Set<string>>(() => new Set())
  const [loading, setLoading] = useState(true)

  const applyMe = useCallback((me: AuthMe) => {
    setUser(toAuthUser(me))
    setRoles(me.roles ?? [])
    setPermissions(new Set(me.permissions ?? []))
  }, [])

  const clearState = useCallback(() => {
    setUser(null)
    setRoles([])
    setPermissions(new Set())
  }, [])

  const refresh = useCallback(async () => {
    if (!tokenStorage.get()) {
      clearState()
      return
    }
    const me = await authService.getMe()
    applyMe(me)
  }, [applyMe, clearState])

  useEffect(() => {
    let active = true

    const init = async () => {
      if (!tokenStorage.get()) {
        if (active) setLoading(false)
        return
      }
      try {
        const me = await authService.getMe()
        if (active) applyMe(me)
      } catch {
        if (active) clearState()
      } finally {
        if (active) setLoading(false)
      }
    }

    init()
    return () => {
      active = false
    }
  }, [applyMe, clearState])

  useEffect(() => {
    const handleUnauthorized = () => {
      clearState()
    }
    window.addEventListener('auth:unauthorized', handleUnauthorized)
    return () => window.removeEventListener('auth:unauthorized', handleUnauthorized)
  }, [clearState])

  const hasPermission = useCallback(
    (code: string) => {
      if (!user) return false
      if (user.is_superuser) return true
      return permissions.has(code)
    },
    [user, permissions]
  )

  const hasAllPermissions = useCallback(
    (codes: string[]) => codes.every((code) => hasPermission(code)),
    [hasPermission]
  )

  const hasAnyPermission = useCallback(
    (codes: string[]) => codes.some((code) => hasPermission(code)),
    [hasPermission]
  )

  const logout = useCallback(async () => {
    try {
      await authService.logout()
    } catch {
      // 忽略登出失败，仍清理本地状态
    }
    clearAuthStorage()
    clearState()
    navigate('/login', { replace: true })
  }, [clearState, navigate])

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      roles,
      permissions,
      loading,
      hasPermission,
      hasAllPermissions,
      hasAnyPermission,
      refresh,
      logout,
    }),
    [user, roles, permissions, loading, hasPermission, hasAllPermissions, hasAnyPermission, refresh, logout]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth 必须在 AuthProvider 内使用')
  return ctx
}

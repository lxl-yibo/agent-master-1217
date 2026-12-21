import type { ReactNode } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import Forbidden from './Forbidden'

interface PermissionGuardProps {
  permissions: string[]
  all?: boolean
  children: ReactNode
}

export default function PermissionGuard({ permissions, all = true, children }: PermissionGuardProps) {
  const { hasAllPermissions, hasAnyPermission } = useAuth()
  const allowed = all ? hasAllPermissions(permissions) : hasAnyPermission(permissions)

  if (!allowed) return <Forbidden />
  return <>{children}</>
}

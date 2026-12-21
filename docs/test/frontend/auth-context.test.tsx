import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import { act, renderHook, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { AuthProvider, useAuth } from '@/contexts/AuthContext'
import { tokenStorage } from '@/services/api/client'
import { setMockRole } from '@/services/mock/auth'
import { useAuth as useAuthOutside } from '@/contexts/AuthContext'

function LocationProbe() {
  const location = useLocation()
  return <div data-testid="location">{location.pathname + location.search}</div>
}

function wrapper({ children }: { children: ReactNode }) {
  return (
    <MemoryRouter initialEntries={['/agents']}>
      <AuthProvider>
        {children}
        <LocationProbe />
      </AuthProvider>
    </MemoryRouter>
  )
}

describe('AuthProvider / useAuth', () => {
  it('未在 AuthProvider 内使用 useAuth 时抛出明确错误', () => {
    expect(() => renderHook(() => useAuthOutside())).toThrow('useAuth 必须在 AuthProvider 内使用')
  })

  it('无 token 时加载结束且未登录，权限判断恒为 false', async () => {
    const { result } = renderHook(() => useAuth(), { wrapper })
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.user).toBeNull()
    expect(result.current.roles).toEqual([])
    expect(result.current.permissions.size).toBe(0)
    expect(result.current.hasPermission('agent:list')).toBe(false)
    expect(result.current.hasAllPermissions(['agent:list'])).toBe(false)
    expect(result.current.hasAnyPermission(['agent:list', 'model:list'])).toBe(false)
  })

  it('有 token 时调用 getMe 加载超管用户与全部 69 项权限', async () => {
    tokenStorage.set('mock-token')
    setMockRole('admin')
    const { result } = renderHook(() => useAuth(), { wrapper })
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.user?.username).toBe('admin')
    expect(result.current.user?.is_superuser).toBe(true)
    expect(result.current.roles[0].code).toBe('admin')
    expect(result.current.permissions.size).toBe(69)
    expect(result.current.hasPermission('any:code')).toBe(true)
    expect(result.current.hasAllPermissions(['agent:delete', 'unknown:code'])).toBe(true)
    expect(result.current.hasAnyPermission([])).toBe(false)
  })

  it('只读运营账号按权限集合进行单权限/全权限/任一权限判断', async () => {
    tokenStorage.set('mock-token')
    setMockRole('operator')
    const { result } = renderHook(() => useAuth(), { wrapper })
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.user?.is_superuser).toBe(false)
    expect(result.current.permissions.size).toBe(18)
    expect(result.current.hasPermission('agent:list')).toBe(true)
    expect(result.current.hasPermission('agent:create')).toBe(false)
    expect(result.current.hasAllPermissions(['agent:read', 'model:list'])).toBe(true)
    expect(result.current.hasAllPermissions(['agent:list', 'model:create'])).toBe(false)
    expect(result.current.hasAnyPermission(['role:delete', 'role:list'])).toBe(true)
    expect(result.current.hasAnyPermission(['role:delete', 'user:create'])).toBe(false)
  })

  it('refresh 后按新的 Mock 角色刷新权限集合', async () => {
    tokenStorage.set('mock-token')
    setMockRole('admin')
    const { result } = renderHook(() => useAuth(), { wrapper })
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.hasPermission('agent:create')).toBe(true)

    setMockRole('operator')
    await act(async () => {
      await result.current.refresh()
    })
    expect(result.current.user?.username).toBe('operator')
    expect(result.current.hasPermission('agent:create')).toBe(false)
    expect(result.current.hasPermission('agent:read')).toBe(true)
  })

  it('收到 401 unauthorized 事件时清理登录态', async () => {
    tokenStorage.set('mock-token')
    setMockRole('admin')
    const { result } = renderHook(() => useAuth(), { wrapper })
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.user).not.toBeNull()

    act(() => {
      window.dispatchEvent(new CustomEvent('auth:unauthorized'))
    })
    expect(result.current.user).toBeNull()
    expect(result.current.permissions.size).toBe(0)
    expect(result.current.hasPermission('agent:list')).toBe(false)
  })

  it('logout 清理 token 与用户状态并跳转 /login', async () => {
    tokenStorage.set('mock-token')
    setMockRole('admin')
    const { result } = renderHook(() => useAuth(), { wrapper })
    await waitFor(() => expect(result.current.loading).toBe(false))

    await act(async () => {
      await result.current.logout()
    })
    expect(tokenStorage.get()).toBeNull()
    expect(result.current.user).toBeNull()
    expect(result.current.permissions.size).toBe(0)
    expect(screen.getByTestId('location').textContent).toBe('/login')
  })
})

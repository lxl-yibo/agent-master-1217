import { describe, expect, it } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '@/contexts/AuthContext'
import AuthGuard from '@/components/AuthGuard'
import PermissionGuard from '@/components/PermissionGuard'
import Forbidden from '@/components/Forbidden'
import DashboardLayout from '@/layouts/DashboardLayout'
import { tokenStorage } from '@/services/api/client'
import { setMockRole, type MockRoleKey } from '@/services/mock/auth'

function renderGuarded(role: MockRoleKey | null, entry: string, permissions: string[], allowAll = true) {
  if (role) {
    tokenStorage.set('mock-token')
    setMockRole(role)
  }
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<div>登录页面</div>} />
          <Route path="/403" element={<AuthGuard><Forbidden /></AuthGuard>} />
          <Route
            path={entry}
            element={(
              <AuthGuard>
                <PermissionGuard permissions={permissions} all={allowAll}>
                  <div>受保护页面内容</div>
                </PermissionGuard>
              </AuthGuard>
            )}
          />
        </Routes>
      </AuthProvider>
    </MemoryRouter>
  )
}

function renderLayout(role: MockRoleKey, entry: string) {
  tokenStorage.set('mock-token')
  setMockRole(role)
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<AuthGuard><DashboardLayout /></AuthGuard>}>
            <Route path="system/users" element={<div>用户管理页面</div>} />
            <Route path="system/settings" element={<div>系统配置页面</div>} />
          </Route>
        </Routes>
      </AuthProvider>
    </MemoryRouter>
  )
}

describe('AuthGuard 与 PermissionGuard 路由守卫', () => {
  it('未登录访问受保护路由跳转登录页', async () => {
    renderGuarded(null, '/system/users', ['user:list'])
    expect(await screen.findByText('登录页面')).toBeTruthy()
    expect(screen.queryByText('受保护页面内容')).toBeNull()
  })

  it('只读运营账号访问 /system/users（需 user:list）通过', async () => {
    renderGuarded('operator', '/system/users', ['user:list'])
    expect(await screen.findByText('受保护页面内容')).toBeTruthy()
  })

  it('只读运营账号访问 /system/settings（需 system_setting:read）展示 403 页面且不登出', async () => {
    renderGuarded('operator', '/system/settings', ['system_setting:read'])
    expect(await screen.findByText('403 无权访问该页面')).toBeTruthy()
    expect(screen.queryByText('受保护页面内容')).toBeNull()
    expect(tokenStorage.get()).toBe('mock-token')
  })

  it('只读访客无任何系统权限访问 /system/users 展示 403 页面', async () => {
    renderGuarded('viewer', '/system/users', ['user:list'])
    expect(await screen.findByText('403 无权访问该页面')).toBeTruthy()
  })

  it('多权限路由缺少任一权限时展示 403，超管可访问', async () => {
    const first = renderGuarded('operator', '/models/create', ['model:create', 'provider:list'])
    expect(await screen.findByText('403 无权访问该页面')).toBeTruthy()
    first.unmount()

    renderGuarded('admin', '/models/create', ['model:create', 'provider:list'])
    expect(await screen.findByText('受保护页面内容')).toBeTruthy()
  })

  it('any 模式满足任一权限即通过', async () => {
    renderGuarded('operator', '/any', ['model:create', 'role:list'], false)
    expect(await screen.findByText('受保护页面内容')).toBeTruthy()
  })
})

describe('DashboardLayout 菜单权限过滤', () => {
  function sidebarLinkTexts(container: HTMLElement) {
    const aside = container.querySelector('aside')
    expect(aside).toBeTruthy()
    return Array.from(aside!.querySelectorAll('a')).map((a) => a.textContent?.trim() || '')
  }

  it('超管显示全部菜单及系统管理全部子项', async () => {
    const { container } = renderLayout('admin', '/system/users')
    expect(await screen.findByText('用户管理页面')).toBeTruthy()
    await waitFor(() => {
      const texts = sidebarLinkTexts(container)
      expect(texts).toContain('工作台')
      expect(texts).toContain('Agent管理')
      expect(texts).toContain('对话日志')
      expect(texts).toContain('数据统计')
    })
    const texts = sidebarLinkTexts(container)
    ;['用户管理', '角色管理', '权限管理', 'API密钥', '审计日志', '告警规则', '系统配置'].forEach((label) => {
      expect(texts).toContain(label)
    })
  })

  it('只读运营账号隐藏无权限菜单，系统管理仅显示用户/角色/权限管理', async () => {
    const { container } = renderLayout('operator', '/system/users')
    expect(await screen.findByText('用户管理页面')).toBeTruthy()
    await waitFor(() => {
      expect(sidebarLinkTexts(container)).toContain('Agent管理')
    })
    const texts = sidebarLinkTexts(container)
    expect(texts).not.toContain('对话日志')
    expect(texts).not.toContain('数据统计')
    expect(texts).toContain('用户管理')
    expect(texts).toContain('角色管理')
    expect(texts).toContain('权限管理')
    expect(texts).not.toContain('API密钥')
    expect(texts).not.toContain('审计日志')
    expect(texts).not.toContain('告警规则')
    expect(texts).not.toContain('系统配置')
  })

  it('只读访客无系统管理权限时隐藏整个系统管理分组', async () => {
    const { container } = renderLayout('viewer', '/')
    await waitFor(() => {
      expect(sidebarLinkTexts(container)).toContain('Agent管理')
    })
    const asideText = container.querySelector('aside')?.textContent || ''
    expect(sidebarLinkTexts(container)).toContain('对话日志')
    expect(sidebarLinkTexts(container)).toContain('数据统计')
    expect(asideText).not.toContain('系统管理')
    expect(asideText).not.toContain('用户管理')
  })
})

import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider, useAuth } from '@/contexts/AuthContext'
import Dashboard from '@/pages/Dashboard'
import { tokenStorage } from '@/services/api/client'
import { mockAuthService, setMockRole } from '@/services/mock/auth'
import type { AuthMe } from '@/services/types/auth'

function AuthProbe() {
  const { loading, user } = useAuth()
  return <div data-testid="auth-probe">{loading ? 'loading' : `ready:${user?.username ?? 'none'}`}</div>
}

function renderDashboard(role: 'admin' | 'operator', element: ReactNode = <Dashboard />) {
  tokenStorage.set('mock-token')
  setMockRole(role)
  return render(
    <MemoryRouter initialEntries={['/']}>
      <AuthProvider>
        <AuthProbe />
        {element}
      </AuthProvider>
    </MemoryRouter>
  )
}

describe('工作台权限控制（DASH-02 / DASH-03）', () => {
  it('超管显示全部 4 个快捷入口与 Agent 排行榜', async () => {
    const { container } = renderDashboard('admin')
    await waitFor(() => expect(screen.getByTestId('auth-probe').textContent).toBe('ready:admin'))

    expect(await screen.findByText('快捷入口')).toBeTruthy()
    expect(screen.getByText('新建 Agent')).toBeTruthy()
    expect(screen.getByText('新建 Prompt')).toBeTruthy()
    expect(screen.getByText('创建知识库')).toBeTruthy()
    expect(screen.getByText('注册工具')).toBeTruthy()
    expect(container.querySelector('a[href="/agents/create"]')).toBeTruthy()
    expect(container.querySelector('a[href="/prompts/create"]')).toBeTruthy()
    expect(container.querySelector('a[href="/knowledge/create"]')).toBeTruthy()
    expect(container.querySelector('a[href="/tools/create"]')).toBeTruthy()
    expect(await screen.findByText('Agent排行榜')).toBeTruthy()
  })

  it('只读运营账号不显示任何快捷入口，但保留有权限的 Agent 排行榜', async () => {
    renderDashboard('operator')
    await waitFor(() => expect(screen.getByTestId('auth-probe').textContent).toBe('ready:operator'))

    expect(await screen.findByText('今日调用量')).toBeTruthy()
    expect(screen.queryByText('快捷入口')).toBeNull()
    expect(screen.queryByText('新建 Agent')).toBeNull()
    expect(screen.queryByText('新建 Prompt')).toBeNull()
    expect(screen.queryByText('创建知识库')).toBeNull()
    expect(screen.queryByText('注册工具')).toBeNull()
    expect(await screen.findByText('Agent排行榜')).toBeTruthy()
  })

  it('无 agent:list 权限时隐藏 Agent 排行榜且不显示快捷入口', async () => {
    tokenStorage.set('mock-token')
    const profile: AuthMe = {
      id: 20,
      username: 'model_reader',
      email: 'model_reader@example.com',
      is_active: true,
      is_superuser: false,
      roles: [],
      permissions: ['model:list'],
    }
    vi.spyOn(mockAuthService, 'getMe').mockResolvedValue(profile)
    render(
      <MemoryRouter initialEntries={['/']}>
        <AuthProvider>
          <AuthProbe />
          <Dashboard />
        </AuthProvider>
      </MemoryRouter>
    )
    await waitFor(() => expect(screen.getByTestId('auth-probe').textContent).toBe('ready:model_reader'))

    expect(await screen.findByText('今日调用量')).toBeTruthy()
    expect(screen.queryByText('快捷入口')).toBeNull()
    expect(screen.queryByText('Agent排行榜')).toBeNull()
    expect(screen.getByText('模型总数')).toBeTruthy()
  })
})

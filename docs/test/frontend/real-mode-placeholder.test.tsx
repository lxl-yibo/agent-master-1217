import type { ReactNode } from 'react'
import { describe, expect, it, vi, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

vi.mock('@/services/config', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/config')>()
  return { ...actual, USE_MOCK: false }
})

vi.mock('@/services/auth', async () => {
  const { mockAuthService } = await import('@/services/mock/auth')
  return { authService: mockAuthService }
})

import { AuthProvider, useAuth } from '@/contexts/AuthContext'
import AnalyticsUsage from '@/pages/analytics/Usage'
import AnalyticsCosts from '@/pages/analytics/Costs'
import AnalyticsEvaluation from '@/pages/analytics/Evaluation'
import ConversationList from '@/pages/conversation/List'
import ConversationDetail from '@/pages/conversation/Detail'
import Dashboard from '@/pages/Dashboard'
import SystemApiKeys from '@/pages/system/ApiKeys'
import SystemAudit from '@/pages/system/Audit'
import SystemAlerts from '@/pages/system/Alerts'
import SystemSettings from '@/pages/system/Settings'
import { tokenStorage } from '@/services/api/client'
import { setMockRole } from '@/services/mock/auth'

function AuthProbe() {
  const { loading, user } = useAuth()
  return <div data-testid="auth-probe">{loading ? 'loading' : `ready:${user?.username ?? 'none'}`}</div>
}

function renderRealMode(element: ReactNode, initialEntry = '/') {
  tokenStorage.set('mock-token')
  setMockRole('admin')
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <AuthProvider>
        <AuthProbe />
        {element}
      </AuthProvider>
    </MemoryRouter>
  )
}

afterEach(() => {
  localStorage.clear()
})

describe('真实模式占位模块降级（不请求不存在的后端接口）', () => {
  it('数据统计三页展示空态占位且不发起请求', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const usage = renderRealMode(<AnalyticsUsage />)
    await waitFor(() => expect(screen.getByTestId('auth-probe').textContent).toBe('ready:admin'))
    expect(screen.getByText('数据统计功能即将上线，当前环境暂未接入后端统计接口。')).toBeTruthy()
    usage.unmount()

    const costs = renderRealMode(<AnalyticsCosts />)
    await waitFor(() => expect(screen.getByTestId('auth-probe').textContent).toBe('ready:admin'))
    expect(screen.getByText('数据统计功能即将上线，当前环境暂未接入后端统计接口。')).toBeTruthy()
    costs.unmount()

    const evaluation = renderRealMode(<AnalyticsEvaluation />)
    await waitFor(() => expect(screen.getByTestId('auth-probe').textContent).toBe('ready:admin'))
    expect(screen.getByText('数据统计功能即将上线，当前环境暂未接入后端统计接口。')).toBeTruthy()

    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('对话日志列表与详情展示空态占位且不发起请求', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const list = renderRealMode(<ConversationList />, '/conversations')
    await waitFor(() => expect(screen.getByTestId('auth-probe').textContent).toBe('ready:admin'))
    expect(screen.getByText('对话日志功能即将上线，当前环境暂未接入后端对话接口。')).toBeTruthy()
    list.unmount()

    renderRealMode(
      <Routes>
        <Route path="/conversations/:id" element={<ConversationDetail />} />
      </Routes>,
      '/conversations/1'
    )
    await waitFor(() => expect(screen.getByTestId('auth-probe').textContent).toBe('ready:admin'))
    expect(screen.getByText('对话日志功能即将上线，当前环境暂未接入后端对话接口。')).toBeTruthy()
    expect(screen.getByRole('button', { name: '返回列表' })).toBeTruthy()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('系统管理 4 个占位页真实模式展示空态占位且不发起请求', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const cases: Array<{ element: ReactNode; message: string }> = [
      { element: <SystemApiKeys />, message: 'API 密钥功能即将上线，当前环境暂未接入后端接口。' },
      { element: <SystemAudit />, message: '审计日志功能即将上线，当前环境暂未接入后端接口。' },
      { element: <SystemAlerts />, message: '告警管理功能即将上线，当前环境暂未接入后端接口。' },
      { element: <SystemSettings />, message: '系统配置功能即将上线，当前环境暂未接入后端接口。' },
    ]
    for (const item of cases) {
      const view = renderRealMode(item.element)
      await waitFor(() => expect(screen.getByTestId('auth-probe').textContent).toBe('ready:admin'))
      expect(screen.getByText(item.message)).toBeTruthy()
      view.unmount()
    }
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('工作台真实模式仅调用 /agents 与 /models，不调用 /dashboard/*', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => ({
      status: 200,
      ok: true,
      json: async () => ({ code: 200, message: 'success', data: { items: [], total: 0, page: 1, page_size: 10 } }),
    }))
    vi.stubGlobal('fetch', fetchMock)

    renderRealMode(<Dashboard />, '/')
    await waitFor(() => expect(screen.getByTestId('auth-probe').textContent).toBe('ready:admin'))
    expect(await screen.findByText('今日调用量')).toBeTruthy()

    await waitFor(() => {
      expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(2)
    })
    const urls = fetchMock.mock.calls.map((call) => String(call[0]))
    expect(urls.some((url) => url.includes('/agents'))).toBe(true)
    expect(urls.some((url) => url.includes('/models'))).toBe(true)
    expect(urls.every((url) => !url.includes('/dashboard'))).toBe(true)
  })
})

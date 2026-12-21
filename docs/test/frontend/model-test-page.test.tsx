import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '@/contexts/AuthContext'
import ModelTest from '@/pages/model/Test'
import { API_BASE } from '@/services/config'
import { navigationService, tokenStorage } from '@/services/api/client'
import { setMockRole } from '@/services/mock/auth'

function fakeResponse(status: number): Response {
  return {
    status,
    ok: status >= 200 && status < 300,
    json: async () => ({}),
  } as Response
}

function renderModelTest() {
  tokenStorage.set('mock-token')
  setMockRole('admin')
  return render(
    <MemoryRouter initialEntries={['/models/1/test']}>
      <AuthProvider>
        <Routes>
          <Route path="/models/:id/test" element={<ModelTest />} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>
  )
}

describe('模型测试页直接 fetch 的鉴权适配', () => {
  it('使用 tokenStorage 与 API_BASE 发起请求，403 时提示无权限且不登出', async () => {
    const fetchMock = vi.fn().mockResolvedValue(fakeResponse(403))
    vi.stubGlobal('fetch', fetchMock)
    const { container } = renderModelTest()

    expect(await screen.findByText('模型测试 - GPT-4o')).toBeTruthy()
    const input = screen.getByPlaceholderText('输入您的问题...')
    fireEvent.change(input, { target: { value: '你好' } })
    fireEvent.click(container.querySelector('button[aria-label="发送"]')!)

    expect(await screen.findByText('无权限执行该操作')).toBeTruthy()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe(`${API_BASE}/chat/stream`)
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer mock-token')
    expect(tokenStorage.get()).toBe('mock-token')
  })

  it('401 时清理登录态并触发登录重定向', async () => {
    const redirectSpy = vi.spyOn(navigationService, 'redirectToLogin').mockImplementation(() => {})
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(fakeResponse(401)))
    const { container } = renderModelTest()

    expect(await screen.findByText('模型测试 - GPT-4o')).toBeTruthy()
    fireEvent.change(screen.getByPlaceholderText('输入您的问题...'), { target: { value: '你好' } })
    fireEvent.click(container.querySelector('button[aria-label="发送"]')!)

    expect(await screen.findByText('登录已过期，请重新登录')).toBeTruthy()
    await waitFor(() => {
      expect(tokenStorage.get()).toBeNull()
      expect(redirectSpy).toHaveBeenCalledTimes(1)
    })
  })
})

import { describe, expect, it, vi, afterEach } from 'vitest'
import {
  apiClient,
  ForbiddenError,
  navigationService,
  tokenStorage,
  UnauthorizedError,
} from '@/services/api/client'
import { subscribeToast } from '@/lib/toast'

function fakeResponse(body: unknown, status = 200): Response {
  return {
    status,
    ok: status >= 200 && status < 300,
    json: async () => body,
  } as Response
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('ApiClient 状态码与业务码处理', () => {
  it('成功响应解包 data 并附带 Authorization 头', async () => {
    tokenStorage.set('token-123')
    const fetchMock = vi.fn().mockResolvedValue(fakeResponse({ code: 200, message: 'success', data: { ok: true } }))
    vi.stubGlobal('fetch', fetchMock)

    const data = await apiClient.get<{ ok: boolean }>('/users/search')
    expect(data).toEqual({ ok: true })
    const [, init] = fetchMock.mock.calls[0]
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer token-123')
  })

  it('401 清理 token、触发 unauthorized 事件、重定向登录并抛 UnauthorizedError', async () => {
    tokenStorage.set('token-123')
    localStorage.setItem('user', '{"id":1}')
    vi.spyOn(navigationService, 'redirectToLogin').mockImplementation(() => {})
    const listener = vi.fn()
    window.addEventListener('auth:unauthorized', listener)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(fakeResponse({ code: 401, message: '未登录' }, 401)))

    await expect(apiClient.get('/users')).rejects.toBeInstanceOf(UnauthorizedError)
    expect(tokenStorage.get()).toBeNull()
    expect(localStorage.getItem('user')).toBeNull()
    expect(listener).toHaveBeenCalledTimes(1)
    expect(navigationService.redirectToLogin).toHaveBeenCalledTimes(1)
    window.removeEventListener('auth:unauthorized', listener)
  })

  it('403 不清理 token、不跳转，提示无权限并抛 ForbiddenError', async () => {
    tokenStorage.set('token-123')
    const redirectSpy = vi.spyOn(navigationService, 'redirectToLogin').mockImplementation(() => {})
    const toast = vi.fn()
    const unsubscribe = subscribeToast(toast)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(fakeResponse({ code: 403, message: '无权限' }, 403)))

    await expect(apiClient.delete('/users/1')).rejects.toBeInstanceOf(ForbiddenError)
    expect(tokenStorage.get()).toBe('token-123')
    expect(redirectSpy).not.toHaveBeenCalled()
    expect(toast).toHaveBeenCalledWith({ id: expect.any(Number), message: '无权限执行该操作', kind: 'error' })
    unsubscribe()
  })

  it('HTTP 200 但业务码 403 同样按无权限处理', async () => {
    tokenStorage.set('token-123')
    vi.spyOn(navigationService, 'redirectToLogin').mockImplementation(() => {})
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(fakeResponse({ code: 403, message: '无权限执行该操作', data: null })))

    await expect(apiClient.get('/roles')).rejects.toBeInstanceOf(ForbiddenError)
    expect(tokenStorage.get()).toBe('token-123')
  })

  it('业务错误码抛出后端 message', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(fakeResponse({ code: 10002, message: '用户不存在', data: null })))
    await expect(apiClient.post('/auth/login', {})).rejects.toThrow('用户不存在')
  })

  it('responseType=blob 时返回 Blob 响应体', async () => {
    tokenStorage.set('token-123')
    const blob = new Blob(['date,calls\n2024-02-01,10'], { type: 'text/csv' })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      status: 200,
      ok: true,
      blob: async () => blob,
    } as Response))

    const result = await apiClient.get<Blob>('/analytics/cost/export', {
      params: { format: 'csv' },
      responseType: 'blob',
    })
    expect(result).toBe(blob)
    expect(result.size).toBeGreaterThan(0)
  })

  it('responseType=blob 时 403 仍按无权限处理并保留 token', async () => {
    tokenStorage.set('token-123')
    vi.spyOn(navigationService, 'redirectToLogin').mockImplementation(() => {})
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      status: 403,
      ok: false,
      blob: async () => new Blob([]),
    } as Response))

    await expect(apiClient.get<Blob>('/analytics/cost/export', { responseType: 'blob' }))
      .rejects.toBeInstanceOf(ForbiddenError)
    expect(tokenStorage.get()).toBe('token-123')
  })
})

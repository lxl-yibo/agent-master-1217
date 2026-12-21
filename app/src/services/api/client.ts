import { API_BASE } from '../config'
import { showToast } from '@/lib/toast'

// Token 管理
export const tokenStorage = {
  get: () => localStorage.getItem('access_token'),
  set: (token: string) => localStorage.setItem('access_token', token),
  remove: () => localStorage.removeItem('access_token'),
}

export class ForbiddenError extends Error {
  readonly status = 403
  constructor(message = '无权限执行该操作') {
    super(message)
    this.name = 'ForbiddenError'
  }
}

export class UnauthorizedError extends Error {
  readonly status = 401
  constructor(message = '未登录或登录已过期') {
    super(message)
    this.name = 'UnauthorizedError'
  }
}

// 401 重定向入口独立封装，便于测试时替换
export const navigationService = {
  redirectToLogin(): void {
    if (typeof window === 'undefined') return
    if (window.location.pathname === '/login') return
    const current = window.location.pathname + window.location.search + window.location.hash
    window.location.assign(`/login?from=${encodeURIComponent(current)}`)
  },
}

export function clearAuthStorage(): void {
  tokenStorage.remove()
  if (typeof localStorage !== 'undefined') localStorage.removeItem('user')
}

export function handleUnauthorized(): void {
  clearAuthStorage()
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('auth:unauthorized'))
  }
  navigationService.redirectToLogin()
}

class ApiClient {
  private baseUrl: string

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl
  }

  private getHeaders(): Record<string, string> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    const token = tokenStorage.get()
    if (token) headers['Authorization'] = `Bearer ${token}`
    return headers
  }

  private async handleResponse<T>(res: Response, responseType: 'json' | 'blob' = 'json'): Promise<T> {
    if (responseType === 'blob') {
      if (res.status === 401) {
        handleUnauthorized()
        throw new UnauthorizedError('未登录或登录已过期')
      }
      if (res.status === 403) {
        showToast('无权限执行该操作', 'error')
        throw new ForbiddenError('无权限执行该操作')
      }
      if (!res.ok) {
        throw new Error(`API Error: ${res.status}`)
      }
      return (await res.blob()) as unknown as T
    }

    let json: { code?: number; message?: string; data?: T } | null = null
    try {
      json = await res.json()
    } catch {
      // 响应体为空或非 JSON
    }
    const code = json?.code

    if (res.status === 401 || code === 401) {
      handleUnauthorized()
      throw new UnauthorizedError(json?.message || '未登录或登录已过期')
    }

    if (res.status === 403 || code === 403) {
      showToast('无权限执行该操作', 'error')
      throw new ForbiddenError(json?.message || '无权限执行该操作')
    }

    if (!res.ok) {
      throw new Error(json?.message || `API Error: ${res.status}`)
    }

    if (code !== undefined && code !== 200 && code !== 0) {
      throw new Error(json?.message || '请求失败')
    }

    return json && json.data !== undefined ? (json.data as T) : (json as unknown as T)
  }

  async get<T>(path: string, options?: { params?: Record<string, unknown>; responseType?: 'json' | 'blob' }): Promise<T> {
    const url = new URL(`${this.baseUrl}${path}`)
    if (options?.params) {
      Object.entries(options.params).forEach(([key, value]) => {
        if (value !== undefined && value !== null) {
          url.searchParams.set(key, String(value))
        }
      })
    }
    const res = await fetch(url.toString(), { headers: this.getHeaders() })
    return this.handleResponse<T>(res, options?.responseType)
  }

  async post<T>(path: string, body?: unknown): Promise<T> {
    const isFormData = body instanceof FormData
    const headers = this.getHeaders()
    if (isFormData) delete headers['Content-Type'] // let browser set multipart boundary
    const res = await fetch(`${this.baseUrl}${path}`, {
      method: 'POST',
      headers,
      body: isFormData ? body : body ? JSON.stringify(body) : undefined,
    })
    return this.handleResponse<T>(res)
  }

  async put<T>(path: string, body?: unknown): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      method: 'PUT',
      headers: this.getHeaders(),
      body: body ? JSON.stringify(body) : undefined,
    })
    return this.handleResponse<T>(res)
  }

  async delete<T>(path: string): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      method: 'DELETE',
      headers: this.getHeaders(),
    })
    return this.handleResponse<T>(res)
  }
}

export const apiClient = new ApiClient(API_BASE)

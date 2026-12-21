import { API_BASE } from '../config'
import { apiClient, clearAuthStorage, tokenStorage } from './client'
import type { AuthMe } from '../types/auth'

export interface LoginRequest {
  username: string
  password: string
  captcha_key: string
  captcha_code: string
}

export interface TokenResponse {
  access_token: string
  token_type: string
}

export interface CaptchaResponse {
  key: string
  image: string // base64
}

const RAW_BASE = API_BASE

async function rawPost<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${RAW_BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  let json: { code?: number; message?: string; data?: T } | null = null
  try {
    json = await res.json()
  } catch {
    // ignore empty body
  }
  if (!res.ok || (json?.code !== undefined && json.code !== 200 && json.code !== 0)) {
    throw new Error(json?.message || '请求失败')
  }
  return json && json.data !== undefined ? (json.data as T) : (json as unknown as T)
}

async function rawGet<T>(path: string): Promise<T> {
  const res = await fetch(`${RAW_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
  })
  let json: { code?: number; message?: string; data?: T } | null = null
  try {
    json = await res.json()
  } catch {
    // ignore empty body
  }
  if (!res.ok) throw new Error(json?.message || '请求失败')
  if (json?.code !== undefined && json.code !== 200 && json.code !== 0) {
    throw new Error(json.message || '请求失败')
  }
  return json && json.data !== undefined ? (json.data as T) : (json as unknown as T)
}

export const apiAuthService = {
  async getCaptcha(): Promise<CaptchaResponse> {
    return rawGet<CaptchaResponse>('/captcha')
  },

  async login(data: LoginRequest): Promise<TokenResponse> {
    const result = await rawPost<TokenResponse>('/auth/login', data)
    tokenStorage.set(result.access_token)
    return result
  },

  async getMe(): Promise<AuthMe> {
    return apiClient.get<AuthMe>('/auth/me')
  },

  async logout(): Promise<void> {
    try {
      await apiClient.post('/auth/logout')
    } finally {
      clearAuthStorage()
    }
  },

  isLoggedIn(): boolean {
    return !!tokenStorage.get()
  },
}

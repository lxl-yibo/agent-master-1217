import type { LoginRequest, TokenResponse, CaptchaResponse } from '../api/auth'
import type { AuthMe } from '../types/auth'
import { tokenStorage } from '../api/client'
import {
  BUILTIN_PERMISSION_CODES,
  OPERATOR_READONLY_PERMISSIONS,
} from '@/constants/permissions'

export type MockRoleKey = 'admin' | 'operator' | 'viewer'

const MOCK_ROLE_STORAGE_KEY = 'mock_role'

export const MOCK_VIEWER_PERMISSIONS: readonly string[] = [
  'agent:list',
  'agent:read',
  'provider:list',
  'provider:read',
  'model:list',
  'model:read',
  'prompt:list',
  'prompt:read',
  'knowledge:list',
  'knowledge:read',
  'tool:list',
  'tool:read',
  'conversation:list',
  'analytics:view',
]

function buildProfile(role: MockRoleKey): AuthMe {
  if (role === 'operator') {
    return {
      id: 2,
      username: 'operator',
      email: 'operator@example.com',
      is_active: true,
      is_superuser: false,
      roles: [{ id: 2, code: 'operator', name: '运营人员' }],
      permissions: [...OPERATOR_READONLY_PERMISSIONS],
    }
  }
  if (role === 'viewer') {
    return {
      id: 3,
      username: 'viewer',
      email: 'viewer@example.com',
      is_active: true,
      is_superuser: false,
      roles: [{ id: 3, code: 'viewer', name: '只读访客' }],
      permissions: [...MOCK_VIEWER_PERMISSIONS],
    }
  }
  return {
    id: 1,
    username: 'admin',
    email: 'admin@example.com',
    is_active: true,
    is_superuser: true,
    roles: [{ id: 1, code: 'admin', name: '超级管理员' }],
    permissions: [...BUILTIN_PERMISSION_CODES],
  }
}

export function getMockRole(): MockRoleKey {
  const saved = localStorage.getItem(MOCK_ROLE_STORAGE_KEY)
  if (saved === 'admin' || saved === 'operator' || saved === 'viewer') return saved
  return 'admin'
}

export function setMockRole(role: MockRoleKey): void {
  localStorage.setItem(MOCK_ROLE_STORAGE_KEY, role)
}

// Mock 验证码（固定返回，前端自行生成图片）
export const mockAuthService = {
  async getCaptcha(): Promise<CaptchaResponse> {
    await new Promise((r) => setTimeout(r, 200))
    // 返回一个固定 key，mock 模式下登录时不校验验证码
    return { key: 'mock-captcha-key', image: '' }
  },

  async login(data: LoginRequest): Promise<TokenResponse> {
    await new Promise((r) => setTimeout(r, 800))
    if (!data.username || !data.password) throw new Error('请输入用户名和密码')
    const role: MockRoleKey =
      data.username === 'operator' || data.username === 'viewer' ? data.username : 'admin'
    setMockRole(role)
    const token = 'mock-token-' + Date.now()
    tokenStorage.set(token)
    const profile = buildProfile(role)
    localStorage.setItem(
      'user',
      JSON.stringify({
        id: profile.id,
        username: profile.username,
        email: profile.email,
        is_active: profile.is_active,
        is_superuser: profile.is_superuser,
      })
    )
    return { access_token: token, token_type: 'bearer' }
  },

  async getMe(): Promise<AuthMe> {
    await new Promise((r) => setTimeout(r, 150))
    if (!tokenStorage.get()) throw new Error('未登录')
    return buildProfile(getMockRole())
  },

  async logout(): Promise<void> {
    tokenStorage.remove()
    localStorage.removeItem('user')
  },

  isLoggedIn(): boolean {
    return !!tokenStorage.get()
  },
}

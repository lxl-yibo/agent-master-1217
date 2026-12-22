import { describe, expect, it } from 'vitest'
import {
  BUILTIN_PERMISSION_CODES,
  BUILTIN_PERMISSION_CODE_SET,
  BUILTIN_ROLE_CODES,
  OPERATOR_READONLY_PERMISSIONS,
  PERMISSION_CATALOG,
  PERMISSION_MODULES,
  getPermissionModule,
  isBuiltinPermission,
  isBuiltinRole,
} from '@/constants/permissions'
import {
  MOCK_VIEWER_PERMISSIONS,
  getMockRole,
  mockAuthService,
  setMockRole,
} from '@/services/mock/auth'
import { tokenStorage } from '@/services/api/client'

describe('权限目录常量（与后端 70 项内置权限点一致）', () => {
  it('内置权限点共 70 个且编码唯一', () => {
    expect(PERMISSION_CATALOG).toHaveLength(70)
    expect(BUILTIN_PERMISSION_CODES).toHaveLength(70)
    expect(BUILTIN_PERMISSION_CODE_SET.size).toBe(70)
  })

  it('模块分组数量符合后端目录', () => {
    const counts = Object.fromEntries(PERMISSION_MODULES.map((m) => [m.key, m.permissions.length]))
    expect(counts).toEqual({
      agent: 9,
      provider: 6,
      model: 5,
      prompt: 7,
      knowledge: 12,
      tool: 8,
      user: 5,
      role: 6,
      permission: 5,
      assistant: 1,
      page: 6,
    })
  })

  it('运营人员只读权限为 18 项且全部属于内置目录', () => {
    expect(OPERATOR_READONLY_PERMISSIONS).toHaveLength(18)
    OPERATOR_READONLY_PERMISSIONS.forEach((code) => {
      expect(isBuiltinPermission(code)).toBe(true)
    })
  })

  it('内置角色与内置权限判断正确', () => {
    expect(BUILTIN_ROLE_CODES).toEqual(['admin', 'operator'])
    expect(isBuiltinRole('admin')).toBe(true)
    expect(isBuiltinRole('operator')).toBe(true)
    expect(isBuiltinRole('developer')).toBe(false)
    expect(isBuiltinPermission('agent:list')).toBe(true)
    expect(isBuiltinPermission('custom:foo')).toBe(false)
    expect(getPermissionModule('agent:list')?.key).toBe('agent')
    expect(getPermissionModule('conversation:list')?.key).toBe('page')
  })
})

describe('Mock 认证服务角色档案', () => {
  it('默认角色为 admin，getMe 返回超管与全部 70 项权限', async () => {
    tokenStorage.set('mock-token')
    expect(getMockRole()).toBe('admin')
    const me = await mockAuthService.getMe()
    expect(me.is_superuser).toBe(true)
    expect(me.username).toBe('admin')
    expect(me.permissions).toHaveLength(70)
    expect(me.roles[0].code).toBe('admin')
  })

  it('切换为 operator 后返回只读 18 项权限且非超管', async () => {
    tokenStorage.set('mock-token')
    setMockRole('operator')
    const me = await mockAuthService.getMe()
    expect(me.is_superuser).toBe(false)
    expect(me.permissions).toHaveLength(18)
    expect(me.permissions).toContain('agent:read')
    expect(me.permissions).not.toContain('agent:create')
    expect(me.roles[0].code).toBe('operator')
  })

  it('切换为 viewer 后返回页面只读权限且不含系统管理权限', async () => {
    tokenStorage.set('mock-token')
    setMockRole('viewer')
    const me = await mockAuthService.getMe()
    expect(me.is_superuser).toBe(false)
    expect(me.permissions).toEqual([...MOCK_VIEWER_PERMISSIONS])
    expect(me.permissions).toContain('conversation:list')
    expect(me.permissions).toContain('analytics:view')
    expect(me.permissions).not.toContain('user:list')
  })

  it('logout 清理本地 token 与用户信息', async () => {
    tokenStorage.set('mock-token')
    localStorage.setItem('user', '{"id":1}')
    await mockAuthService.logout()
    expect(tokenStorage.get()).toBeNull()
    expect(localStorage.getItem('user')).toBeNull()
  })

  it('无 token 调用 getMe 抛出未登录错误', async () => {
    await expect(mockAuthService.getMe()).rejects.toThrow('未登录')
  })
})

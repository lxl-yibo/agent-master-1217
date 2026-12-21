import { describe, expect, it } from 'vitest'
import { mockSystemService } from '@/services/mock/system'

describe('Mock 系统管理服务 RBAC 增改与关联清理', () => {
  it('创建/编辑角色写入内存并可在列表查询', async () => {
    const created = await mockSystemService.createRole({ name: 'auditor', displayName: '审计员', description: '审计角色' })
    const paged = await mockSystemService.getRolesPaged({ keyword: 'auditor', page: 1, pageSize: 10 })
    expect(paged.data.some((r) => r.id === created.id)).toBe(true)

    const updated = await mockSystemService.updateRole(created.id, { displayName: '高级审计员' })
    expect(updated.displayName).toBe('高级审计员')
    await mockSystemService.deleteRole(created.id)
    const afterDelete = await mockSystemService.getRolesPaged({ keyword: 'auditor', page: 1, pageSize: 10 })
    expect(afterDelete.data.some((r) => r.id === created.id)).toBe(false)
  })

  it('创建用户写入内存并拒绝重复用户名/邮箱', async () => {
    const created = await mockSystemService.createUser({
      username: 'rbac_tester',
      email: 'rbac_tester@example.com',
      name: '测试用户',
    })
    const paged = await mockSystemService.getUsers({ search: 'rbac_tester' })
    expect(paged.total).toBe(1)
    expect(paged.data[0].id).toBe(created.id)

    await expect(
      mockSystemService.createUser({ username: 'rbac_tester', email: 'other@example.com', name: '重复' })
    ).rejects.toThrow('用户名已存在')
    await expect(
      mockSystemService.createUser({ username: 'other_user', email: 'rbac_tester@example.com', name: '重复邮箱' })
    ).rejects.toThrow('邮箱已存在')
    await mockSystemService.deleteUser(created.id)
  })

  it('删除自定义权限时清理角色权限关联', async () => {
    const created = await mockSystemService.createPermission({ code: 'custom:temp', name: '临时权限' })
    await mockSystemService.assignRolePermissions('role-002', [created.id])
    let role = await mockSystemService.getRole('role-002')
    expect(role.permissions).toContain('custom:temp')

    await mockSystemService.deletePermission(created.id)
    role = await mockSystemService.getRole('role-002')
    expect(role.permissions).not.toContain('custom:temp')
  })

  it('重复权限编码创建被拒绝', async () => {
    await expect(
      mockSystemService.createPermission({ code: 'agent:list', name: '重复权限' })
    ).rejects.toThrow('权限编码已存在')
  })
})

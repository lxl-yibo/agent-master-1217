import type { PaginatedResponse } from '../types/common';
import type { User, Role, ApiKey, AuditLog, SystemAlert, SystemSettings } from '../types/system';
import { mockUsers, mockRoles, mockApiKeys, mockAuditLogs, mockSystemAlerts, mockSystemSettings, mockPermissions } from './data/system';
import { isBuiltinPermission, isBuiltinRole } from '@/constants/permissions';

export const mockSystemService = {
  // 用户管理
  async getUsers(params?: {
    page?: number;
    pageSize?: number;
    search?: string;
    role?: string;
    status?: string;
  }): Promise<PaginatedResponse<User>> {
    let filtered = [...mockUsers];

    if (params?.search) {
      const search = params.search.toLowerCase();
      filtered = filtered.filter(
        (u) =>
          u.username.toLowerCase().includes(search) ||
          u.name.toLowerCase().includes(search) ||
          u.email.toLowerCase().includes(search)
      );
    }

    if (params?.role) {
      filtered = filtered.filter((u) => u.role === params.role);
    }

    if (params?.status) {
      filtered = filtered.filter((u) => u.status === params.status);
    }

    const page = params?.page || 1;
    const pageSize = params?.pageSize || 10;
    const start = (page - 1) * pageSize;
    const end = start + pageSize;

    return {
      data: filtered.slice(start, end),
      total: filtered.length,
      page,
      pageSize,
    };
  },

  async getUser(id: string): Promise<User> {
    const user = mockUsers.find((u) => u.id === id);
    if (!user) throw new Error('用户不存在');
    return user;
  },

  async createUser(data: Partial<User>): Promise<User> {
    if (mockUsers.some((u) => u.username === data.username)) throw new Error('用户名已存在');
    if (mockUsers.some((u) => u.email === data.email)) throw new Error('邮箱已存在');
    const newUser: User = {
      id: `user-${Date.now()}`,
      username: data.username || '',
      email: data.email || '',
      name: data.name || '',
      avatar: data.avatar || '',
      roleId: data.roleId || '',
      roleName: data.roleName || '',
      role: data.role || 'viewer',
      status: 'active',
      department: data.department || '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    mockUsers.push(newUser);
    return newUser;
  },

  async updateUser(id: string, data: Partial<User>): Promise<User> {
    const user = await this.getUser(id);
    const updated = { ...user, ...data, updatedAt: new Date().toISOString() };
    const idx = mockUsers.findIndex((u) => u.id === id);
    if (idx >= 0) mockUsers[idx] = updated;
    return updated;
  },

  async deleteUser(id: string): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 500));
    const idx = mockUsers.findIndex((u) => u.id === id);
    if (idx >= 0) mockUsers.splice(idx, 1);
  },

  async assignUserRoles(userId: string, roleIds: string[]): Promise<User> {
    await new Promise((resolve) => setTimeout(resolve, 300));
    const user = mockUsers.find((u) => u.id === userId);
    if (!user) throw new Error('用户不存在');
    const roles = roleIds.map((id) => mockRoles.find((r) => r.id === id));
    if (roles.some((r) => !r)) throw new Error('角色不存在');
    const first = roles[0] as (Role & { displayName?: string }) | undefined;
    const updated = {
      ...user,
      role: first?.name || '',
      roleId: first?.id || '',
      roleName: first?.displayName || first?.name || '',
    } as User;
    const idx = mockUsers.findIndex((u) => u.id === userId);
    if (idx >= 0) mockUsers[idx] = updated;
    return updated;
  },

  // 角色管理
  async getRoles(): Promise<Role[]> {
    return mockRoles;
  },

  async getRolesPaged(params?: { page?: number; pageSize?: number; keyword?: string }): Promise<PaginatedResponse<Role>> {
    let filtered = [...mockRoles];
    if (params?.keyword) {
      const kw = params.keyword.toLowerCase();
      filtered = filtered.filter(r =>
        r.name.toLowerCase().includes(kw) ||
        (r as unknown as { displayName?: string }).displayName?.toLowerCase().includes(kw) ||
        r.description?.toLowerCase().includes(kw)
      );
    }
    const page = params?.page || 1;
    const pageSize = params?.pageSize || 10;
    const start = (page - 1) * pageSize;
    return { data: filtered.slice(start, start + pageSize), total: filtered.length, page, pageSize };
  },

  async getRole(id: string): Promise<Role> {
    const role = mockRoles.find((r) => r.id === id);
    if (!role) throw new Error('角色不存在');
    return role;
  },

  async createRole(data: Partial<Role>): Promise<Role> {
    if (mockRoles.some((r) => r.name === data.name)) throw new Error('角色编码已存在');
    const newRole: Role = {
      id: `role-${Date.now()}`,
      name: data.name || '',
      displayName: data.displayName || '',
      description: data.description || '',
      permissions: data.permissions || [],
      userCount: 0,
      isSystem: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    mockRoles.push(newRole);
    return newRole;
  },

  async updateRole(id: string, data: Partial<Role>): Promise<Role> {
    const role = await this.getRole(id);
    const updated = { ...role, ...data, updatedAt: new Date().toISOString() };
    const idx = mockRoles.findIndex((r) => r.id === id);
    if (idx >= 0) mockRoles[idx] = updated;
    return updated;
  },

  async deleteRole(id: string): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 500));
    const role = mockRoles.find((r) => r.id === id);
    if (!role) throw new Error('角色不存在');
    if (isBuiltinRole(role.name)) throw new Error('内置角色不可删除');
    mockRoles.splice(mockRoles.findIndex((r) => r.id === id), 1);
  },

  async assignRolePermissions(roleId: string, permissionIds: string[]): Promise<Role> {
    await new Promise((resolve) => setTimeout(resolve, 300));
    const role = await this.getRole(roleId);
    const perms = permissionIds.map((pid) => mockPermissions.find((p) => p.id === pid));
    if (perms.some((p) => !p)) throw new Error('权限不存在');
    const updated = {
      ...role,
      permissions: perms.map((p) => p!.code),
      updatedAt: new Date().toISOString(),
    } as unknown as Role;
    const idx = mockRoles.findIndex((r) => r.id === roleId);
    if (idx >= 0) mockRoles[idx] = updated;
    return updated;
  },

  // API密钥管理
  async getApiKeys(params?: {
    page?: number;
    pageSize?: number;
    status?: string;
  }): Promise<PaginatedResponse<ApiKey>> {
    let filtered = [...mockApiKeys];

    if (params?.status) {
      filtered = filtered.filter((k) => k.status === params.status);
    }

    const page = params?.page || 1;
    const pageSize = params?.pageSize || 10;
    const start = (page - 1) * pageSize;
    const end = start + pageSize;

    return {
      data: filtered.slice(start, end),
      total: filtered.length,
      page,
      pageSize,
    };
  },

  async createApiKey(data: Partial<ApiKey>): Promise<ApiKey> {
    const newKey: ApiKey = {
      id: `key-${Date.now()}`,
      name: data.name || '',
      key: `sk-${Math.random().toString(36).substring(2, 15)}`,
      status: 'active',
      permissions: data.permissions || [],
      rateLimit: data.rateLimit || 100,
      usageCount: 0,
      createdAt: new Date().toISOString(),
      createdBy: 'current-user',
    };
    return newKey;
  },

  async deleteApiKey(id: string): Promise<void> {
    void id;
    await new Promise((resolve) => setTimeout(resolve, 500));
  },

  // 审计日志
  async getAuditLogs(params?: {
    page?: number;
    pageSize?: number;
    userId?: string;
    action?: string;
    startDate?: string;
    endDate?: string;
  }): Promise<PaginatedResponse<AuditLog>> {
    let filtered = [...mockAuditLogs];

    if (params?.userId) {
      filtered = filtered.filter((l) => l.userId === params.userId);
    }

    if (params?.action) {
      filtered = filtered.filter((l) => l.action.includes(params.action!));
    }

    const page = params?.page || 1;
    const pageSize = params?.pageSize || 10;
    const start = (page - 1) * pageSize;
    const end = start + pageSize;

    return {
      data: filtered.slice(start, end),
      total: filtered.length,
      page,
      pageSize,
    };
  },

  // 系统告警
  async getSystemAlerts(params?: {
    status?: string;
    severity?: string;
  }): Promise<SystemAlert[]> {
    let filtered = [...mockSystemAlerts];

    if (params?.status) {
      filtered = filtered.filter((a) => a.status === params.status);
    }

    if (params?.severity) {
      filtered = filtered.filter((a) => a.severity === params.severity);
    }

    return filtered;
  },

  async acknowledgeAlert(id: string): Promise<void> {
    void id;
    await new Promise((resolve) => setTimeout(resolve, 500));
  },

  async resolveAlert(id: string): Promise<void> {
    void id;
    await new Promise((resolve) => setTimeout(resolve, 500));
  },

  // 系统设置
  async getSettings(): Promise<SystemSettings> {
    return mockSystemSettings;
  },

  async updateSettings(data: Partial<SystemSettings>): Promise<SystemSettings> {
    await new Promise((resolve) => setTimeout(resolve, 500));
    return { ...mockSystemSettings, ...data };
  },

  // 权限管理
  async getPermissions(): Promise<{ id: string; code: string; name: string; description: string | null }[]> {
    return mockPermissions;
  },

  async getPermissionsPaged(params?: { page?: number; pageSize?: number; keyword?: string }) {
    let filtered = [...mockPermissions];
    if (params?.keyword) {
      const kw = params.keyword.toLowerCase();
      filtered = filtered.filter(p =>
        p.code.toLowerCase().includes(kw) || p.name.toLowerCase().includes(kw)
      );
    }
    const page = params?.page || 1;
    const pageSize = params?.pageSize || 10;
    const start = (page - 1) * pageSize;
    return { data: filtered.slice(start, start + pageSize), total: filtered.length, page, pageSize };
  },

  async createPermission(data: { code: string; name: string; description?: string }) {
    await new Promise(r => setTimeout(r, 300));
    if (mockPermissions.some(p => p.code === data.code)) throw new Error('权限编码已存在');
    const created = { id: `perm-${Date.now()}`, code: data.code, name: data.name, description: data.description || '' };
    mockPermissions.push(created);
    return created;
  },

  async updatePermission(id: string, data: { name?: string; description?: string }) {
    await new Promise(r => setTimeout(r, 300));
    const perm = mockPermissions.find(p => p.id === id);
    if (!perm) throw new Error('权限不存在');
    Object.assign(perm, data);
    return { ...perm };
  },

  async deletePermission(id: string): Promise<void> {
    await new Promise(r => setTimeout(r, 300));
    const idx = mockPermissions.findIndex(p => p.id === id);
    if (idx === -1) throw new Error('权限不存在');
    const code = mockPermissions[idx].code;
    if (isBuiltinPermission(code)) throw new Error('内置权限不可删除');
    mockRoles.forEach(role => {
      role.permissions = role.permissions.filter(p => p !== code);
    });
    mockPermissions.splice(idx, 1);
  },
};

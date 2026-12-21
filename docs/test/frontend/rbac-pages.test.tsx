import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from '@/contexts/AuthContext'
import { tokenStorage } from '@/services/api/client'
import { mockAuthService, setMockRole } from '@/services/mock/auth'
import { mockSystemService } from '@/services/mock/system'
import type { AuthMe } from '@/services/types/auth'
import SystemUsers from '@/pages/system/Users'
import SystemRoles from '@/pages/system/Roles'
import SystemPermissions from '@/pages/system/Permissions'
import AgentList from '@/pages/agent/List'
import PromptCreate from '@/pages/prompt/Create'
import KnowledgeList from '@/pages/knowledge/List'
import KnowledgeTest from '@/pages/knowledge/Test'

function AuthProbe() {
  const { loading, user } = useAuth()
  return <div data-testid="auth-probe">{loading ? 'loading' : `ready:${user?.username ?? 'none'}`}</div>
}

async function renderWithAuth(role: 'admin' | 'operator' | 'viewer', element: ReactNode, initialEntry = '/') {
  tokenStorage.set('mock-token')
  setMockRole(role)
  const utils = render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <AuthProvider>
        <AuthProbe />
        {element}
      </AuthProvider>
    </MemoryRouter>
  )
  const username = role === 'admin' ? 'admin' : role
  await waitFor(() => {
    expect(screen.getByTestId('auth-probe').textContent).toBe(`ready:${username}`)
  })
  return utils
}

function renderWithCustomProfile(profile: AuthMe, element: ReactNode, initialEntry = '/') {
  tokenStorage.set('mock-token')
  vi.spyOn(mockAuthService, 'getMe').mockResolvedValue(profile)
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <AuthProvider>
        <AuthProbe />
        {element}
      </AuthProvider>
    </MemoryRouter>
  )
}

describe('用户管理页按钮权限与保护', () => {
  it('只读运营账号隐藏创建/分配角色/删除按钮', async () => {
    const { container } = await renderWithAuth('operator', <SystemUsers />)
    await waitFor(() => expect(screen.getByText('admin')).toBeTruthy())
    expect(screen.queryByRole('button', { name: /添加用户/ })).toBeNull()
    expect(container.querySelectorAll('button[title="分配角色"]').length).toBe(0)
    expect(container.querySelectorAll('button[title="删除"]').length).toBe(0)
  })

  it('超管显示创建与操作按钮，当前登录用户行隐藏删除并提示当前账号', async () => {
    const { container } = await renderWithAuth('admin', <SystemUsers />)
    await waitFor(() => expect(screen.getByText('admin')).toBeTruthy())
    expect(screen.getByRole('button', { name: /添加用户/ })).toBeTruthy()
    expect(container.querySelectorAll('button[title="分配角色"]').length).toBeGreaterThan(0)
    expect(container.querySelectorAll('button[title="删除"]').length).toBeGreaterThan(0)

    const adminRow = screen.getByText('admin').closest('tr')
    expect(adminRow).toBeTruthy()
    expect(adminRow!.textContent).toContain('当前账号')
    expect(adminRow!.querySelector('button[title="删除"]')).toBeNull()
    const otherRow = screen.getByText('zhangsan').closest('tr')
    expect(otherRow!.querySelector('button[title="删除"]')).not.toBeNull()
  })
})

describe('角色管理页按钮权限与内置角色保护', () => {
  it('只读运营账号隐藏创建/编辑/分配权限/删除按钮并展示内置不可删除提示', async () => {
    const { container } = await renderWithAuth('operator', <SystemRoles />)
    await waitFor(() => expect(screen.getByText('系统管理员')).toBeTruthy())
    expect(screen.queryByRole('button', { name: /创建角色/ })).toBeNull()
    expect(container.querySelectorAll('button[title="编辑"]').length).toBe(0)
    expect(container.querySelectorAll('button[title="分配权限"]').length).toBe(0)
    expect(container.querySelectorAll('button[title="删除"]').length).toBe(0)
    expect(screen.getAllByText('内置不可删除').length).toBe(2)
  })

  it('超管可按权限操作角色，内置角色无删除按钮，自定义角色可删除', async () => {
    const { container } = await renderWithAuth('admin', <SystemRoles />)
    await waitFor(() => expect(screen.getByText('系统管理员')).toBeTruthy())
    expect(screen.getByRole('button', { name: /创建角色/ })).toBeTruthy()
    expect(container.querySelectorAll('button[title="编辑"]').length).toBe(4)
    expect(container.querySelectorAll('button[title="分配权限"]').length).toBe(4)
    expect(container.querySelectorAll('button[title="删除"]').length).toBe(2)
    expect(screen.getAllByText('内置不可删除').length).toBe(2)
  })

  it('Mock 服务拒绝删除内置角色', async () => {
    await expect(mockSystemService.deleteRole('role-001')).rejects.toThrow('内置角色不可删除')
    await expect(mockSystemService.deleteRole('role-003')).rejects.toThrow('内置角色不可删除')
  })
})

describe('权限管理页按钮权限与内置权限保护', () => {
  it('只读运营账号隐藏创建/编辑/删除按钮，内置权限显示不可删除提示', async () => {
    const { container } = await renderWithAuth('operator', <SystemPermissions />)
    await waitFor(() => expect(screen.getByText('查看Agent列表')).toBeTruthy())
    expect(screen.queryByRole('button', { name: /创建权限/ })).toBeNull()
    expect(container.querySelectorAll('button[title="编辑"]').length).toBe(0)
    expect(container.querySelectorAll('button[title="删除"]').length).toBe(0)
    expect(screen.getAllByText('内置不可删除').length).toBe(5)
  })

  it('超管可创建/编辑，当前页内置权限均无删除按钮', async () => {
    const { container } = await renderWithAuth('admin', <SystemPermissions />)
    await waitFor(() => expect(screen.getByText('查看Agent列表')).toBeTruthy())
    expect(screen.getByRole('button', { name: /创建权限/ })).toBeTruthy()
    expect(container.querySelectorAll('button[title="编辑"]').length).toBe(5)
    expect(container.querySelectorAll('button[title="删除"]').length).toBe(0)
    expect(screen.getAllByText('内置不可删除').length).toBe(5)
  })

  it('Mock 服务拒绝删除内置权限', async () => {
    await expect(mockSystemService.deletePermission('perm-001')).rejects.toThrow('内置权限不可删除')
  })
})

describe('业务页面按钮级权限控制', () => {
  it('Agent 列表：只读账号隐藏新建与行内操作按钮', async () => {
    const operatorView = await renderWithAuth('operator', <AgentList />)
    await waitFor(() => expect(screen.getByText('客服助手')).toBeTruthy())
    expect(screen.queryByRole('button', { name: /新建Agent/ })).toBeNull()
    expect(operatorView.container.querySelectorAll('tbody button').length).toBe(0)
    operatorView.unmount()

    const adminView = await renderWithAuth('admin', <AgentList />)
    await waitFor(() => expect(screen.getByText('客服助手')).toBeTruthy())
    expect(screen.getByRole('button', { name: /新建Agent/ })).toBeTruthy()
    expect(adminView.container.querySelectorAll('tbody button').length).toBeGreaterThan(0)
  })

  it('Prompt 创建页：保存草稿与发布按钮分别按权限显隐', async () => {
    const baseProfile: AuthMe = {
      id: 10,
      username: 'prompt_creator',
      email: 'creator@example.com',
      is_active: true,
      is_superuser: false,
      roles: [{ id: 10, code: 'custom', name: '自定义角色' }],
      permissions: ['prompt:create'],
    }
    const createOnly = renderWithCustomProfile(baseProfile, <PromptCreate />)
    await waitFor(() => expect(screen.getByTestId('auth-probe').textContent).toBe('ready:prompt_creator'))
    expect(screen.getByRole('button', { name: /保存草稿/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^发布$/ })).toBeNull()
    createOnly.unmount()

    const withPublish = {
      ...baseProfile,
      permissions: ['prompt:create', 'prompt:publish'],
    }
    renderWithCustomProfile(withPublish, <PromptCreate />)
    await waitFor(() => expect(screen.getByTestId('auth-probe').textContent).toBe('ready:prompt_creator'))
    expect(screen.getByRole('button', { name: /保存草稿/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /^发布$/ })).toBeTruthy()
  })

  it('Prompt 编辑页：保存并发布需同时具备保存权限与 prompt:publish', async () => {
    const editProfile: AuthMe = {
      id: 11,
      username: 'prompt_editor',
      email: 'editor@example.com',
      is_active: true,
      is_superuser: false,
      roles: [],
      permissions: ['prompt:read', 'prompt:update'],
    }
    renderWithCustomProfile(
      editProfile,
      <Routes>
        <Route path="/prompts/:id/edit" element={<PromptCreate />} />
      </Routes>,
      '/prompts/1/edit'
    )
    await waitFor(() => expect(screen.getByTestId('auth-probe').textContent).toBe('ready:prompt_editor'))
    await waitFor(() => expect(screen.getByText('编辑 Prompt')).toBeTruthy())
    expect(screen.getByRole('button', { name: /保存草稿/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^发布$/ })).toBeNull()
    expect(screen.getByRole('button', { name: /版本历史/ })).toBeTruthy()
  })

  it('Agent 列表：仅有 agent:list 时行不可点击且无行内操作按钮', async () => {
    const listOnly: AuthMe = {
      id: 13,
      username: 'agent_list_only',
      email: 'agent_list@example.com',
      is_active: true,
      is_superuser: false,
      roles: [],
      permissions: ['agent:list'],
    }
    const { container } = renderWithCustomProfile(listOnly, <AgentList />)
    await waitFor(() => expect(screen.getByTestId('auth-probe').textContent).toBe('ready:agent_list_only'))
    expect(await screen.findByText('客服助手')).toBeTruthy()
    const row = screen.getByText('客服助手').closest('tr')
    expect(row?.className).not.toContain('cursor-pointer')
    expect(container.querySelectorAll('tbody button').length).toBe(0)
  })

  it('知识库列表：仅有 knowledge:list 时标题不可点击且无查看/设置/删除按钮', async () => {
    const listOnly: AuthMe = {
      id: 14,
      username: 'kb_list_only',
      email: 'kb_list@example.com',
      is_active: true,
      is_superuser: false,
      roles: [],
      permissions: ['knowledge:list'],
    }
    const { container } = renderWithCustomProfile(listOnly, <KnowledgeList />)
    await waitFor(() => expect(screen.getByTestId('auth-probe').textContent).toBe('ready:kb_list_only'))
    expect(await screen.findByText('产品知识库')).toBeTruthy()
    const titleCell = screen.getByText('产品知识库').closest('td')
    expect(titleCell?.className).not.toContain('cursor-pointer')
    expect(container.querySelectorAll('tbody button').length).toBe(0)
  })

  it('知识库检索测试页：执行检索按钮按 knowledge:retrieval_test 显隐', async () => {
    const noTestProfile: AuthMe = {
      id: 12,
      username: 'kb_reader',
      email: 'kb@example.com',
      is_active: true,
      is_superuser: false,
      roles: [],
      permissions: ['knowledge:read'],
    }
    const first = renderWithCustomProfile(
      noTestProfile,
      <Routes><Route path="/knowledge/:id/test" element={<KnowledgeTest />} /></Routes>,
      '/knowledge/1/test'
    )
    await waitFor(() => expect(screen.getByTestId('auth-probe').textContent).toBe('ready:kb_reader'))
    expect(screen.queryByRole('button', { name: /开始检索/ })).toBeNull()
    first.unmount()
    vi.restoreAllMocks()

    renderWithAuth(
      'admin',
      <Routes><Route path="/knowledge/:id/test" element={<KnowledgeTest />} /></Routes>,
      '/knowledge/1/test'
    )
    await waitFor(() => expect(screen.getByRole('button', { name: /开始检索/ })).toBeTruthy())
  })
})

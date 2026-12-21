import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '@/contexts/AuthContext'
import Login from '@/pages/Login'
import { tokenStorage } from '@/services/api/client'
import { setMockRole } from '@/services/mock/auth'

function renderLogin(entry: string) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/system/users" element={<div>目标页面：用户管理</div>} />
          <Route path="/" element={<div>工作台页面</div>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>
  )
}

describe('登录页与权限加载衔接', () => {
  it('未登录用户在登录页不会提前跳转，登录成功后加载权限并返回原目标路径', async () => {
    const { container } = renderLogin('/login?from=%2Fsystem%2Fusers')

    const captchaEl = await waitFor(() => {
      const el = container.querySelector('span.text-xl')
      expect(el?.textContent).toMatch(/^[A-Z2-9]{4}$/)
      return el!
    })
    const captchaCode = captchaEl.textContent || ''

    fireEvent.change(screen.getByLabelText('用户名'), { target: { value: 'operator' } })
    fireEvent.change(screen.getByLabelText('密码'), { target: { value: '123456' } })
    fireEvent.change(screen.getByLabelText('验证码'), { target: { value: captchaCode } })
    fireEvent.click(screen.getByRole('button', { name: '登录' }))

    expect(await screen.findByText('目标页面：用户管理', {}, { timeout: 4000 })).toBeTruthy()
    expect(tokenStorage.get()).toBeTruthy()
  })

  it('已登录用户访问 /login 自动跳转工作台', async () => {
    tokenStorage.set('mock-token')
    setMockRole('admin')
    renderLogin('/login')
    expect(await screen.findByText('工作台页面', {}, { timeout: 3000 })).toBeTruthy()
  })

  it('验证码错误时停留在登录页并提示', async () => {
    const { container } = renderLogin('/login')
    await waitFor(() => {
      expect(container.querySelector('span.text-xl')?.textContent).toMatch(/^[A-Z2-9]{4}$/)
    })
    fireEvent.change(screen.getByLabelText('用户名'), { target: { value: 'admin' } })
    fireEvent.change(screen.getByLabelText('密码'), { target: { value: '123456' } })
    fireEvent.change(screen.getByLabelText('验证码'), { target: { value: 'ZZZZ' } })
    fireEvent.click(screen.getByRole('button', { name: '登录' }))

    expect(await screen.findByText('验证码错误')).toBeTruthy()
    expect(tokenStorage.get()).toBeNull()
  })
})

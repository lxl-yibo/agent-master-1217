import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import AssistantChat from '@/pages/assistant/Chat'

function getSendButton(): HTMLButtonElement {
  return screen.getByRole('button', { name: '发送' }) as HTMLButtonElement
}

describe('智能助手页面（Mock 模式）', () => {
  it('加载模型列表并默认选中默认模型', async () => {
    render(<AssistantChat />)

    const select = (await screen.findByLabelText('选择模型')) as HTMLSelectElement
    await waitFor(() => {
      expect(select.value).toBe('1')
    })
    expect(screen.getByText('GPT-4o（OpenAI）')).toBeTruthy()
    expect(screen.getByText('DeepSeek Chat（DeepSeek）')).toBeTruthy()
    expect(screen.getByText('你好，我是辰光智能助手')).toBeTruthy()
  })

  it('发送消息后展示用户气泡与助手回复', async () => {
    render(<AssistantChat />)
    await screen.findByLabelText('选择模型')

    fireEvent.change(screen.getByPlaceholderText(/输入你的问题/), {
      target: { value: '你好' },
    })
    fireEvent.click(getSendButton())

    expect(await screen.findByText('正在思考...')).toBeTruthy()
    expect(
      await screen.findByText(/已收到你的消息：「你好」/)
    ).toBeTruthy()
    expect(screen.queryByText('正在思考...')).toBeNull()
  })

  it('空输入时发送按钮禁用，Enter 可发送', async () => {
    render(<AssistantChat />)
    await screen.findByLabelText('选择模型')

    expect(getSendButton().disabled).toBe(true)

    const textarea = screen.getByPlaceholderText(/输入你的问题/)
    fireEvent.change(textarea, { target: { value: '用 Enter 发送' } })
    await waitFor(() => {
      expect(getSendButton().disabled).toBe(false)
    })

    fireEvent.keyDown(textarea, { key: 'Enter' })
    expect(await screen.findByText(/已收到你的消息：「用 Enter 发送」/)).toBeTruthy()
  })

  it('清空对话后回到空态欢迎语', async () => {
    render(<AssistantChat />)
    await screen.findByLabelText('选择模型')

    fireEvent.change(screen.getByPlaceholderText(/输入你的问题/), {
      target: { value: '待清空' },
    })
    fireEvent.click(getSendButton())
    await screen.findByText(/已收到你的消息：「待清空」/)

    fireEvent.click(screen.getByRole('button', { name: /清空对话/ }))

    expect(await screen.findByText('你好，我是辰光智能助手')).toBeTruthy()
    expect(screen.queryByText(/已收到你的消息：「待清空」/)).toBeNull()
  })
})

import { useEffect, useRef, useState } from 'react'
import { Loader2, RotateCcw, Send, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import { assistantService } from '@/services/assistant'
import type { AssistantModel, ChatMessage } from '@/services/assistant'

export default function AssistantChat() {
  const [models, setModels] = useState<AssistantModel[]>([])
  const [selectedModelId, setSelectedModelId] = useState<number | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sourceHint, setSourceHint] = useState<string | null>(null)
  const bottomRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    let cancelled = false
    const loadModels = async () => {
      try {
        const data = await assistantService.getModels()
        if (cancelled) return
        setModels(data)
        const preferred = data.find((item) => item.is_default) ?? data[0]
        setSelectedModelId(preferred ? preferred.id : null)
      } catch (err) {
        if (cancelled) return
        setError(err instanceof Error ? err.message : '模型列表加载失败')
      }
    }
    void loadModels()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    bottomRef.current?.scrollIntoView?.({ block: 'end' })
  }, [messages, sending])

  const handleSend = async () => {
    const content = input.trim()
    if (!content || sending) return

    const nextMessages: ChatMessage[] = [...messages, { role: 'user', content }]
    setMessages(nextMessages)
    setInput('')
    setError(null)
    setSending(true)

    try {
      const result = await assistantService.chat({
        messages: nextMessages,
        model_id: selectedModelId,
      })
      setMessages([...nextMessages, { role: 'assistant', content: result.reply }])
      setSourceHint(
        result.source === 'env' ? `当前由环境变量模型 ${result.model_code} 生成` : null
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : '发送失败，请稍后重试')
    } finally {
      setSending(false)
    }
  }

  const handleClear = () => {
    setMessages([])
    setError(null)
    setSourceHint(null)
  }

  return (
    <div className="p-6">
      <Card className="flex h-[calc(100vh-7rem)] flex-col">
        <CardHeader className="border-b border-gray-200">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-blue-500 to-purple-600">
                <Sparkles className="h-5 w-5 text-white" />
              </div>
              <div>
                <CardTitle className="text-lg">智能助手</CardTitle>
                <p className="text-xs text-muted-foreground">
                  MVP 版本：单次大模型问答，不包含记忆、知识库与工具调用
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <label className="text-sm text-muted-foreground" htmlFor="assistant-model">
                模型
              </label>
              <select
                id="assistant-model"
                aria-label="选择模型"
                className="h-9 min-w-[12rem] rounded-md border border-gray-300 bg-white px-3 text-sm outline-none focus:border-blue-500"
                value={selectedModelId ?? ''}
                onChange={(event) =>
                  setSelectedModelId(event.target.value ? Number(event.target.value) : null)
                }
              >
                {models.length === 0 && <option value="">暂无可用模型</option>}
                {models.map((model) => (
                  <option key={model.id} value={model.id}>
                    {model.name}（{model.provider_name || '未知供应商'}）
                  </option>
                ))}
              </select>
              <Button
                variant="outline"
                size="sm"
                onClick={handleClear}
                disabled={messages.length === 0 || sending}
              >
                <RotateCcw className="mr-1 h-4 w-4" />
                清空对话
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="flex flex-1 flex-col gap-3 overflow-hidden p-4">
          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">
              {error}
            </div>
          )}
          {sourceHint && (
            <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-700">
              {sourceHint}
            </div>
          )}

          <div className="flex-1 space-y-4 overflow-y-auto pr-1">
            {messages.length === 0 && !sending && (
              <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-muted-foreground">
                <Sparkles className="h-8 w-8 text-blue-400" />
                <p className="text-base">你好，我是辰光智能助手</p>
                <p className="text-sm">
                  可以在下方输入问题开始对话；本期为 MVP，刷新页面后对话不会保留。
                </p>
              </div>
            )}

            {messages.map((message, index) => (
              <div
                key={`${message.role}-${index}`}
                className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[80%] whitespace-pre-wrap rounded-lg px-3 py-2 text-sm ${
                    message.role === 'user'
                      ? 'bg-blue-500 text-white'
                      : 'bg-gray-100 text-gray-800'
                  }`}
                >
                  {message.content}
                </div>
              </div>
            ))}

            {sending && (
              <div className="flex justify-start">
                <div className="flex items-center gap-2 rounded-lg bg-gray-100 px-3 py-2 text-sm text-gray-600">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  正在思考...
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          <div className="flex items-end gap-2">
            <Textarea
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault()
                  void handleSend()
                }
              }}
              placeholder="输入你的问题，Enter 发送，Shift + Enter 换行"
              rows={2}
              disabled={sending}
              className="resize-none"
            />
            <Button onClick={() => void handleSend()} disabled={sending || !input.trim()}>
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              发送
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

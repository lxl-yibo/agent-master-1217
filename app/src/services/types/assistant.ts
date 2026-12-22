// 智能助手类型定义（镜像后端 src/modules/assistant/schema.py）

export type ChatRole = 'user' | 'assistant'

export interface ChatMessage {
  role: ChatRole
  content: string
}

export interface AssistantModel {
  id: number
  name: string
  model_id: string
  provider_name: string
  is_default: boolean
}

export interface ChatUsage {
  prompt_tokens: number
  completion_tokens: number
  total_tokens: number
}

export interface ChatResponse {
  reply: string
  model_name: string
  model_code: string
  source: 'provider' | 'env'
  usage: ChatUsage
}

export interface ChatPayload {
  messages: ChatMessage[]
  model_id?: number | null
}

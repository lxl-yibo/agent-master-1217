import type { AssistantModel, ChatPayload, ChatResponse } from '../types/assistant'

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const mockAssistantModels: AssistantModel[] = [
  { id: 1, name: 'GPT-4o', model_id: 'gpt-4o', provider_name: 'OpenAI', is_default: true },
  { id: 2, name: 'GPT-4o Mini', model_id: 'gpt-4o-mini', provider_name: 'OpenAI', is_default: false },
  { id: 3, name: 'DeepSeek Chat', model_id: 'deepseek-chat', provider_name: 'DeepSeek', is_default: false },
]

export const mockAssistantService = {
  async getModels(): Promise<AssistantModel[]> {
    await delay(300)
    return [...mockAssistantModels]
  },

  async chat(payload: ChatPayload): Promise<ChatResponse> {
    await delay(300)
    const lastUserMessage = [...payload.messages].reverse().find((item) => item.role === 'user')
    const model =
      mockAssistantModels.find((item) => item.id === payload.model_id) ??
      mockAssistantModels.find((item) => item.is_default) ??
      mockAssistantModels[0]
    return {
      reply: `已收到你的消息：「${lastUserMessage?.content ?? ''}」。当前为演示模式（Mock），配置模型 API Key 后可获得真实回复。`,
      model_name: model.name,
      model_code: model.model_id,
      source: 'provider',
      usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
    }
  },
}

import { apiClient } from './client'
import type { AssistantModel, ChatPayload, ChatResponse } from '../types/assistant'

export const apiAssistantService = {
  async getModels(): Promise<AssistantModel[]> {
    return apiClient.get('/assistant/models')
  },

  async chat(payload: ChatPayload): Promise<ChatResponse> {
    return apiClient.post('/assistant/chat', payload)
  },
}

export type { AssistantModel, ChatMessage, ChatPayload, ChatResponse, ChatUsage } from '../types/assistant'

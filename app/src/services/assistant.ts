import { USE_MOCK } from './config'
import { mockAssistantService } from './mock/assistant'
import { apiAssistantService } from './api/assistant'

export type { AssistantModel, ChatMessage, ChatPayload, ChatResponse, ChatUsage } from './types/assistant'

export const assistantService = USE_MOCK ? mockAssistantService : apiAssistantService

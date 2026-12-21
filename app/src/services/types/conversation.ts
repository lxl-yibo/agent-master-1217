export interface Conversation {
  id: string
  agentId: string
  agentName: string
  userId: string
  userName: string
  status: 'active' | 'completed' | 'failed' | 'error'
  turnCount: number
  tokenUsage: number
  cost: number
  duration: number
  satisfaction?: number | null
  startedAt: string
  endedAt?: string
  tags?: string[]
  errorMessage?: string
}

export interface ConversationTurn {
  id: string
  conversationId?: string
  role: 'user' | 'assistant'
  content: string
  timestamp: string
  tokenCount?: number
  toolCalls?: ToolCallRecord[]
  trace?: TurnTrace
}

export interface ToolCallRecord {
  toolId: string
  toolName: string
  input: unknown
  output: unknown
  duration: number
  status: string
}

export interface TurnTrace {
  steps: TraceStep[]
  inputTokens: number
  outputTokens: number
  totalDuration: number
  model: string
}

export interface TraceStep {
  id?: string
  turnId?: string
  type: 'receive' | 'retrieval' | 'tool_call' | 'tool' | 'prompt_build' | 'llm_call' | 'llm' | 'response'
  name: string
  input?: unknown
  output?: unknown
  startTime?: string
  endTime?: string
  duration: number
  tokenUsage?: { prompt: number; completion: number; total: number }
  metadata?: {
    knowledgeBaseId?: string
    topK?: number
    toolId?: string
    toolName?: string
    [key: string]: unknown
  }
  status?: 'success' | 'failed' | string
  detail?: Record<string, unknown>
}

export interface ConversationDetail extends Conversation {
  turns: ConversationTurn[]
  annotation?: ConversationAnnotation
}

export interface ConversationAnnotation {
  rating: number
  tags: string[]
  notes: string
  annotatedBy: string
  annotatedAt: string
}

"""智能助手请求/响应 Schema。

客户端只能提交 user / assistant 角色的消息，system 提示词由服务端固定注入。
"""

from typing import Literal

from pydantic import BaseModel, Field


class ChatMessage(BaseModel):
    """单条对话消息（禁止客户端传 system 角色）。"""

    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=4000)


class ChatRequest(BaseModel):
    """对话请求：messages 为前端携带的完整上下文（MVP 不落库）。"""

    messages: list[ChatMessage] = Field(min_length=1, max_length=20)
    model_id: int | None = Field(default=None, description="平台模型 ID，为空则使用默认模型")


class ChatUsage(BaseModel):
    """模型 token 用量（缺失时补 0）。"""

    prompt_tokens: int = 0
    completion_tokens: int = 0
    total_tokens: int = 0


class ChatResponse(BaseModel):
    """对话响应。"""

    reply: str
    model_name: str
    model_code: str
    source: Literal["provider", "env"] = Field(
        description="provider=平台供应商凭证，env=环境变量兜底"
    )
    usage: ChatUsage = ChatUsage()


class AssistantModelRead(BaseModel):
    """助手可用模型（精简字段）。"""

    id: int
    name: str
    model_id: str
    provider_name: str = ""
    is_default: bool = False

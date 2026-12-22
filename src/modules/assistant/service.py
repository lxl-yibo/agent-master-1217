"""智能助手服务层：解析平台模型、选择凭证、调用 OpenAI 兼容接口。

凭证优先级：
1. 平台模型所属供应商的真实密钥（api_key 非空且非 sk-demo-* 占位、endpoint 非空）；
2. 环境变量 OPENAI_API_KEY（此时固定使用 OPENAI_MODEL，忽略页面所选模型）；
3. 均不满足时抛业务码 52001。
"""

from typing import NamedTuple

from openai import APITimeoutError, AsyncOpenAI, OpenAIError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from src.core.config import Settings, get_settings
from src.core.exceptions import BizException
from src.modules.assistant.schema import (
    AssistantModelRead,
    ChatRequest,
    ChatResponse,
    ChatUsage,
)
from src.modules.model.model import LLMModel
from src.modules.model.repository import ModelRepository

# 服务端固定系统提示词，客户端不可覆盖
ASSISTANT_SYSTEM_PROMPT = (
    "你是「辰光 Agent 平台」的智能助手，请使用简体中文、简洁准确地回答用户问题。"
    "当前为 MVP 版本：你无法访问知识库、无法调用工具或 MCP，也没有跨会话记忆；"
    "遇到无法确认的信息请明确说明，不要编造。"
)

# 平台演示供应商的占位密钥前缀，视为未配置真实凭证
DEMO_KEY_PREFIX = "sk-demo-"

ERR_NO_API_KEY = 52001
ERR_MODEL_UNAVAILABLE = 52002
ERR_CALL_FAILED = 52003
ERR_TIMEOUT = 52004
ERR_EMPTY_REPLY = 52005


class ResolvedClient(NamedTuple):
    """一次调用所需的客户端与实际模型信息。"""

    client: AsyncOpenAI
    model_code: str
    model_name: str
    source: str


class AssistantService:
    """智能助手业务层（无表，模型数据复用 ModelRepository）。"""

    def __init__(self, db: AsyncSession) -> None:
        self.repo = ModelRepository(db)

    async def list_models(self) -> list[AssistantModelRead]:
        """返回可用模型列表，默认模型置前。"""
        stmt = (
            select(LLMModel)
            .where(LLMModel.status == "available")
            .order_by(LLMModel.is_default.desc(), LLMModel.id.asc())
        )
        models = (await self.repo.db.execute(stmt)).scalars().all()
        return [
            AssistantModelRead(
                id=model.id,
                name=model.name,
                model_id=model.model_id,
                provider_name=model.provider.name if model.provider else "",
                is_default=model.is_default,
            )
            for model in models
        ]

    async def _resolve_model(self, model_id: int | None) -> LLMModel | None:
        """按 ID 取模型，未指定时取默认模型。"""
        if model_id is not None:
            model = await self.repo.get_by_id(model_id)
            if model is None or model.status != "available":
                raise BizException(
                    code=ERR_MODEL_UNAVAILABLE, message="模型不存在或不可用"
                )
            return model
        return await self.repo.get_default_model()

    def _resolve_client(self, model: LLMModel | None) -> ResolvedClient:
        """按优先级解析客户端；无可用凭证时抛 52001。"""
        settings: Settings = get_settings()
        if model is not None and model.provider is not None:
            api_key = (model.provider.api_key or "").strip()
            endpoint = (model.provider.endpoint or "").strip()
            if api_key and not api_key.startswith(DEMO_KEY_PREFIX) and endpoint:
                return ResolvedClient(
                    client=AsyncOpenAI(
                        api_key=api_key,
                        base_url=endpoint,
                        timeout=settings.ASSISTANT_TIMEOUT_SECONDS,
                    ),
                    model_code=model.model_id,
                    model_name=model.name,
                    source="provider",
                )

        if settings.OPENAI_API_KEY.strip():
            return ResolvedClient(
                client=AsyncOpenAI(
                    api_key=settings.OPENAI_API_KEY.strip(),
                    base_url=settings.OPENAI_BASE_URL,
                    timeout=settings.ASSISTANT_TIMEOUT_SECONDS,
                ),
                model_code=settings.OPENAI_MODEL,
                model_name=settings.OPENAI_MODEL,
                source="env",
            )

        raise BizException(
            code=ERR_NO_API_KEY,
            message="未配置可用的模型 API Key，请在 .env 设置 OPENAI_API_KEY 或在模型供应商中配置真实密钥",
        )

    async def chat(self, data: ChatRequest) -> ChatResponse:
        """一次非流式调用，返回完整回复与 token 用量。"""
        model = await self._resolve_model(data.model_id)
        resolved = self._resolve_client(model)
        messages = [{"role": "system", "content": ASSISTANT_SYSTEM_PROMPT}]
        messages.extend({"role": item.role, "content": item.content} for item in data.messages)

        try:
            completion = await resolved.client.chat.completions.create(
                model=resolved.model_code,
                messages=messages,
                temperature=0.7,
                max_tokens=1024,
            )
        except APITimeoutError as exc:
            raise BizException(
                code=ERR_TIMEOUT, message="模型响应超时，请稍后重试"
            ) from exc
        except OpenAIError as exc:
            raise BizException(
                code=ERR_CALL_FAILED,
                message=f"模型调用失败：{str(exc).splitlines()[0][:200]}",
            ) from exc
        finally:
            await resolved.client.close()

        reply = ""
        if completion.choices:
            reply = (completion.choices[0].message.content or "").strip()
        if not reply:
            raise BizException(code=ERR_EMPTY_REPLY, message="模型未返回内容")

        usage = completion.usage
        return ChatResponse(
            reply=reply,
            model_name=resolved.model_name,
            model_code=resolved.model_code,
            source=resolved.source,
            usage=ChatUsage(
                prompt_tokens=getattr(usage, "prompt_tokens", 0) or 0,
                completion_tokens=getattr(usage, "completion_tokens", 0) or 0,
                total_tokens=getattr(usage, "total_tokens", 0) or 0,
            ),
        )

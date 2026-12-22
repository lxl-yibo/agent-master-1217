"""智能助手 API 层：模型列表与单次非流式对话。"""

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from src.core.base_schema import ResponseSchema
from src.core.permissions import require_permission
from src.infra.database import get_db
from src.modules.assistant.schema import AssistantModelRead, ChatRequest, ChatResponse
from src.modules.assistant.service import AssistantService

router = APIRouter(prefix="/assistant", tags=["智能助手"])


def get_assistant_service(db: AsyncSession = Depends(get_db)) -> AssistantService:
    return AssistantService(db)


@router.get(
    "/models",
    response_model=ResponseSchema[list[AssistantModelRead]],
    summary="智能助手可用模型",
    dependencies=[Depends(require_permission("assistant:chat"))],
)
async def list_assistant_models(
    svc: AssistantService = Depends(get_assistant_service),
):
    result = await svc.list_models()
    return ResponseSchema(data=result)


@router.post(
    "/chat",
    response_model=ResponseSchema[ChatResponse],
    summary="智能助手对话（非流式）",
    dependencies=[Depends(require_permission("assistant:chat"))],
)
async def chat(
    data: ChatRequest,
    svc: AssistantService = Depends(get_assistant_service),
):
    result = await svc.chat(data)
    return ResponseSchema(data=result)

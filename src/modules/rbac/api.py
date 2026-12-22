"""RBAC 授权模块 API 层。

提供登录用户自查授权画像、操作权限校验与菜单访问权限查询接口，
所有接口仅要求登录（由 get_current_user 校验），不绑定额外权限码。
"""

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from src.core.base_schema import ResponseSchema
from src.core.deps import get_current_user
from src.infra.database import get_db
from src.modules.rbac.schema import (
    MenuAccess,
    PermissionCheckRequest,
    PermissionCheckResponse,
    RbacProfileResponse,
)
from src.modules.rbac.service import RbacService
from src.modules.user.model import User

router = APIRouter(prefix="/rbac", tags=["RBAC"])


def get_rbac_service(db: AsyncSession = Depends(get_db)) -> RbacService:
    return RbacService(db)


@router.get(
    "/me",
    response_model=ResponseSchema[RbacProfileResponse],
    summary="获取当前用户授权画像",
)
async def get_rbac_profile(
    current_user: User = Depends(get_current_user),
    svc: RbacService = Depends(get_rbac_service),
) -> ResponseSchema[RbacProfileResponse]:
    """返回当前用户的角色、有效权限码及菜单访问权限。"""
    data = await svc.get_profile(current_user)
    return ResponseSchema(data=data)


@router.post(
    "/check",
    response_model=ResponseSchema[PermissionCheckResponse],
    summary="校验当前用户操作权限",
)
async def check_rbac_permissions(
    data: PermissionCheckRequest,
    current_user: User = Depends(get_current_user),
    svc: RbacService = Depends(get_rbac_service),
) -> ResponseSchema[PermissionCheckResponse]:
    """判断当前用户是否具备指定一个或多个操作权限码。"""
    result = svc.check_permissions(
        current_user,
        data.codes,
        require_all=data.require_all,
    )
    return ResponseSchema(data=result)


@router.get(
    "/menus",
    response_model=ResponseSchema[list[MenuAccess]],
    summary="获取当前用户菜单访问权限",
)
async def get_rbac_menus(
    current_user: User = Depends(get_current_user),
    svc: RbacService = Depends(get_rbac_service),
) -> ResponseSchema[list[MenuAccess]]:
    """返回菜单目录及每个菜单对当前用户是否可见。"""
    return ResponseSchema(data=svc.get_menu_accesses(current_user))

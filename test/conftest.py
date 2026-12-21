"""RBAC 测试公共夹具：独立临时 SQLite 数据库 + 独立 fakeredis 实例。

所有测试通过 FastAPI dependency_overrides 替换 get_db 与 get_redis_client，
不会连接或污染本地 chenguang.db。
"""

from types import SimpleNamespace

import fakeredis.aioredis
import httpx
import pytest_asyncio
from sqlalchemy import event
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from src.core.base_model import Base
from src.infra.database import get_db
from src.infra.redis_cache import get_redis_client
from src.main import app


@pytest_asyncio.fixture
async def rbac_env(tmp_path):
    """提供隔离的 FastAPI 测试客户端、独立 SQLite 会话工厂与 fakeredis。"""
    db_path = tmp_path / "rbac_test.db"
    engine = create_async_engine(f"sqlite+aiosqlite:///{db_path.as_posix()}")

    @event.listens_for(engine.sync_engine, "connect")
    def _enable_sqlite_foreign_keys(dbapi_connection, connection_record) -> None:
        cursor = dbapi_connection.cursor()
        try:
            cursor.execute("PRAGMA foreign_keys=ON")
        finally:
            cursor.close()

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    session_factory = async_sessionmaker(engine, expire_on_commit=False)
    redis_client = fakeredis.aioredis.FakeRedis(decode_responses=True)

    async def override_get_db():
        async with session_factory() as session:
            try:
                yield session
                await session.commit()
            except Exception:
                await session.rollback()
                raise

    async def override_get_redis_client():
        return redis_client

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_redis_client] = override_get_redis_client

    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        yield SimpleNamespace(
            client=client,
            session_factory=session_factory,
            redis=redis_client,
            engine=engine,
        )

    app.dependency_overrides.clear()
    await redis_client.aclose()
    await engine.dispose()

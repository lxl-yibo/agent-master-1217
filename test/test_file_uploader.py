# test_file_uploader.py MinIO Python SDK example
"""本地 MinIO 对象存储冒烟用例。

MinIO 属于可选基础设施（`docker/docker-compose.yaml` 提供），未启动时自动跳过，
避免全量回归因外部服务缺失而失败；启动 MinIO 后该用例会自动执行真实上传。
"""
import io
import socket

import pytest
from minio import Minio

MINIO_ENDPOINT = "localhost:9000"


def _minio_available() -> bool:
    """探测本地 MinIO 端口是否可连接。"""
    try:
        with socket.create_connection(("localhost", 9000), timeout=1):
            return True
    except OSError:
        return False


pytestmark = pytest.mark.skipif(
    not _minio_available(), reason="本地 MinIO 未启动，跳过对象存储集成用例"
)


def test_upload():
    upload()


def upload():
    # Create a client with the MinIO server playground, its access key
    # and secret key.
    client = Minio(
        MINIO_ENDPOINT,
        access_key="NpYsrLCtTyTm6AAT8XYF",
        secret_key="dFJLaq4pw4IYDMxEwtleSiqrtjRBDOykFmVqzIvN",
        secure=False,
    )

    # The destination bucket and filename on the MinIO server
    bucket_name = "python-test-bucket"
    destination_file = "aaa-test.txt"

    # Make the bucket if it doesn't exist.
    found = client.bucket_exists(bucket_name)
    if not found:
        client.make_bucket(bucket_name)
        print("Created bucket", bucket_name)
    else:
        print("Bucket", bucket_name, "already exists")

    # 使用内存数据上传，避免依赖开发机本地文件路径
    content = b"chenguang-agent-platform minio upload test"
    client.put_object(
        bucket_name,
        destination_file,
        io.BytesIO(content),
        length=len(content),
        content_type="text/plain",
    )
    print(
        "uploaded object",
        destination_file,
        "to bucket",
        bucket_name,
        f"({len(content)} bytes)",
    )

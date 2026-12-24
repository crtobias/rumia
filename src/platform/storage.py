import io
from datetime import timedelta
from functools import cache
from urllib.parse import urlparse

from minio import Minio

from src.platform.config import S3_ACCESS_KEY, S3_BUCKET, S3_ENDPOINT, S3_PUBLIC_URL, S3_SECRET_KEY

REGION = "us-east-1"


@cache
def client() -> Minio:
    minio = Minio(S3_ENDPOINT, S3_ACCESS_KEY, S3_SECRET_KEY, secure=False, region=REGION)
    if not minio.bucket_exists(S3_BUCKET):
        minio.make_bucket(S3_BUCKET)
    return minio


@cache
def public_client() -> Minio:
    url = urlparse(S3_PUBLIC_URL)
    return Minio(url.netloc, S3_ACCESS_KEY, S3_SECRET_KEY, secure=url.scheme == "https", region=REGION)


def put(key: str, file: bytes, mime: str):
    client().put_object(S3_BUCKET, key, io.BytesIO(file), len(file), content_type=mime)


def get(key: str) -> bytes:
    response = client().get_object(S3_BUCKET, key)
    try:
        return response.read()
    finally:
        response.close()
        response.release_conn()


def remove(key: str):
    client().remove_object(S3_BUCKET, key)


def storage_uri(key: str) -> str:
    return f"s3://{S3_BUCKET}/{key}"


def public_url(key: str) -> str:
    return public_client().presigned_get_object(S3_BUCKET, key, expires=timedelta(hours=12))

import io
from datetime import timedelta
from functools import cache
from urllib.parse import urlparse

from minio import Minio

from src.platform import vault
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


def key_for(document_id: int, name: str) -> str:
    return name if vault.is_active() else f"{document_id}/{name}"


def put(key: str, file: bytes, mime: str):
    if vault.is_active():
        return vault.write(key, file)
    client().put_object(S3_BUCKET, key, io.BytesIO(file), len(file), content_type=mime)


def get(key: str) -> bytes:
    if vault.is_active():
        return vault.path_of(key).read_bytes()
    response = client().get_object(S3_BUCKET, key)
    try:
        return response.read()
    finally:
        response.close()
        response.release_conn()


def exists(key: str) -> bool:
    return not vault.is_active() or vault.path_of(key).exists()


def modified_at(key: str) -> int | None:
    return vault.modified_at(key) if vault.is_active() else None


def move(key: str, document_id: int, new_name: str) -> str:
    if not vault.is_active():
        return key
    vault.move(key, new_name)
    return new_name


def remove(key: str):
    if vault.is_active():
        return vault.trash(key)
    client().remove_object(S3_BUCKET, key)


def storage_uri(key: str) -> str:
    if vault.is_active():
        return (vault.root() / key).as_uri()
    return f"s3://{S3_BUCKET}/{key}"


def public_url(key: str) -> str | None:
    if vault.is_active():
        return None
    return public_client().presigned_get_object(S3_BUCKET, key, expires=timedelta(hours=12))

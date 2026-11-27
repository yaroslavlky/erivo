"""Файловое хранилище; сетевые и файловые операции вне event loop."""
import asyncio
from pathlib import Path
from typing import Protocol
from uuid import uuid4

class FileStorage(Protocol):
    async def put(self,key:str,data:bytes) -> None: ...
    async def get(self,key:str) -> bytes: ...

class LocalStorage:
    def __init__(self,root: str): self.root=Path(root).resolve()
    def path(self,key: str) -> Path:
        path=(self.root/key).resolve()
        if not path.is_relative_to(self.root): raise ValueError('invalid storage key')
        return path
    async def put(self,key:str,data:bytes) -> None:
        def write():
            path=self.path(key); path.parent.mkdir(parents=True,exist_ok=True)
            tmp=path.with_name(path.name+'.'+uuid4().hex); tmp.write_bytes(data); tmp.replace(path)
        await asyncio.to_thread(write)
    async def get(self,key:str) -> bytes: return await asyncio.to_thread(self.path(key).read_bytes)

class S3Storage:
    def __init__(self,settings):
        import boto3
        self.client=boto3.client('s3',endpoint_url=settings.S3_ENDPOINT,aws_access_key_id=settings.S3_ACCESS_KEY,aws_secret_access_key=settings.S3_SECRET_KEY)
        self.bucket=settings.S3_BUCKET
    async def put(self,key:str,data:bytes) -> None:
        await asyncio.to_thread(self.client.put_object,Bucket=self.bucket,Key=key,Body=data)
    async def get(self,key:str) -> bytes:
        def read():
            body=self.client.get_object(Bucket=self.bucket,Key=key)['Body']
            try: return body.read()
            finally: body.close()
        return await asyncio.to_thread(read)

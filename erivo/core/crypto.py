"""Симметричное шифрование секретов каналов алертов."""

import base64
import hashlib
from typing import Any

from cryptography.fernet import Fernet, InvalidToken

ENCRYPTED_PREFIX = "enc:"


class SecretBox:
    def __init__(self, secret_key: str) -> None:
        key = base64.urlsafe_b64encode(hashlib.sha256(secret_key.encode()).digest())
        self._fernet = Fernet(key)

    def encrypt(self, value: str) -> str:
        if not value or value.startswith(ENCRYPTED_PREFIX):
            return value
        token = self._fernet.encrypt(value.encode()).decode()
        return f"{ENCRYPTED_PREFIX}{token}"

    def decrypt(self, value: str) -> str:
        if not value.startswith(ENCRYPTED_PREFIX):
            return value
        try:
            return self._fernet.decrypt(value.removeprefix(ENCRYPTED_PREFIX).encode()).decode()
        except InvalidToken as exc:
            raise ValueError("cannot decrypt channel secret") from exc

    def encrypt_action(self, action: dict[str, Any]) -> dict[str, Any]:
        result = dict(action)
        for key in ("secret", "token"):
            if isinstance(result.get(key), str):
                result[key] = self.encrypt(result[key])
        return result

    def decrypt_action(self, action: dict[str, Any]) -> dict[str, Any]:
        result = dict(action)
        for key in ("secret", "token"):
            if isinstance(result.get(key), str):
                result[key] = self.decrypt(result[key])
        return result

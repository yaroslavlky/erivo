"""Команды запуска, создания пользователя и миграции."""

import argparse
import asyncio
import getpass
import json
import logging
import signal

from errata.core.container import create_container, running
from errata.core.settings import Settings
from errata.domains.identity.service import IdentityService


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        payload = {
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }
        if record.exc_info:
            payload["exception"] = self.formatException(record.exc_info)
        return json.dumps(payload, ensure_ascii=False)


def configure_logging() -> None:
    handler = logging.StreamHandler()
    handler.setFormatter(JsonFormatter())
    logging.basicConfig(level=logging.INFO, handlers=[handler], force=True)


async def background(settings: Settings) -> None:
    stop = asyncio.Event()
    loop = asyncio.get_running_loop()
    for signal_number in (signal.SIGTERM, signal.SIGINT):
        loop.add_signal_handler(signal_number, stop.set)
    container = create_container(settings)
    async with running(container):
        await stop.wait()


async def create_superuser(settings: Settings, email: str, password: str) -> None:
    container = create_container(settings)
    try:
        service = await container.get(IdentityService)
        user = await service.create_user(email, password, is_superuser=True)
        print({"id": user.id, "email": user.email, "is_superuser": user.is_superuser})
    finally:
        await container.close()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "command", choices=["run", "create-user", "migrate"], default="run", nargs="?"
    )
    parser.add_argument("--email")
    args = parser.parse_args()
    settings = Settings()
    configure_logging()

    if args.command == "migrate":
        from errata.runners.migrate import main as migrate

        migrate()
        return

    if args.command == "create-user":
        email = args.email or input("Email: ")
        password = getpass.getpass("Password: ")
        if len(password) < 8:
            parser.error("Password must be at least 8 characters")
        asyncio.run(create_superuser(settings, email, password))
        return

    if settings.SERVER_ROLE in ("api", "all"):
        from granian import Granian
        from granian.constants import Interfaces, Loops
        from granian.log import LogLevels

        workers = (
            settings.SERVER_WORKERS if settings.SERVER_ROLE == "api" and not settings.lite else 1
        )
        Granian(
            "errata.runners.api:create_app",
            address=settings.HOST,
            port=settings.PORT,
            interface=Interfaces.ASGI,
            workers=workers,
            loop=Loops.uvloop,
            factory=True,
            log_enabled=True,
            log_access=False,
            log_level=LogLevels.info,
            respawn_failed_workers=True,
            workers_kill_timeout=60,
        ).serve()
        return

    asyncio.run(background(settings))


if __name__ == "__main__":
    main()

import pytest

from errata.domains.alerts.network import UnsafeWebhookError, ensure_public_url


async def test_private_webhook_is_rejected():
    with pytest.raises(UnsafeWebhookError):
        await ensure_public_url("http://127.0.0.1/hook", allow_private=False)
    with pytest.raises(UnsafeWebhookError):
        await ensure_public_url("http://169.254.169.254/latest", allow_private=False)


async def test_private_webhook_can_be_enabled_for_local_demo():
    await ensure_public_url("http://127.0.0.1/hook", allow_private=True)

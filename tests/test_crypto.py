from errata.core.crypto import SecretBox


def test_secret_box_round_trip_and_redacts_plaintext():
    box = SecretBox("test-secret")
    action = box.encrypt_action({"type": "webhook", "url": "https://example.com", "secret": "abc"})
    assert action["secret"] != "abc"
    assert action["secret"].startswith("enc:")
    decrypted = box.decrypt_action(action)
    assert decrypted["secret"] == "abc"
    assert decrypted["url"] == "https://example.com"


def test_secret_box_keeps_legacy_plaintext():
    box = SecretBox("test-secret")
    assert box.decrypt_action({"secret": "legacy"})["secret"] == "legacy"

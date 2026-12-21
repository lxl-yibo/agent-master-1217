import time
import uuid

from src.utils.jwt_utils import (
    encode_jwt,
    get_token_remaining_seconds,
    jti_blacklist_key,
    oauth2_scheme,
    verify_jwt,
)


def test_encode_jwt_includes_jti_iat_exp():
    token = encode_jwt({"sub": "1", "username": "admin", "email": "admin@example.com"})
    payload = verify_jwt(token)
    for field in ("sub", "username", "email", "jti", "iat", "exp"):
        assert field in payload
    assert payload["sub"] == "1"
    uuid.UUID(payload["jti"])
    assert payload["exp"] > payload["iat"]


def test_encode_jwt_generates_unique_jti():
    first = verify_jwt(encode_jwt({"sub": "1"}))
    second = verify_jwt(encode_jwt({"sub": "1"}))
    assert first["jti"] != second["jti"]


def test_encode_jwt_preserves_caller_jti():
    payload = verify_jwt(encode_jwt({"sub": "1", "jti": "caller-jti"}))
    assert payload["jti"] == "caller-jti"


def test_token_remaining_seconds():
    token = encode_jwt({"sub": "1"})
    payload = verify_jwt(token)
    remaining = get_token_remaining_seconds(payload)
    assert isinstance(remaining, int)
    assert 0 < remaining <= 30 * 60
    assert get_token_remaining_seconds({"exp": time.time() - 10}) == 0
    assert get_token_remaining_seconds({}) == 0


def test_jti_blacklist_key_format():
    assert jti_blacklist_key("abc-123") == "auth:blacklist:abc-123"


def test_oauth2_scheme_auto_error_disabled():
    assert oauth2_scheme.auto_error is False

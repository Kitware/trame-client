from types import SimpleNamespace

import pytest

from trame_client.ui import core


def _layout(url_query_params=None):
    server = SimpleNamespace(name="srv", port=1234, client_type="vue3")
    if url_query_params is not None:
        server.url_query_params = url_query_params
    return SimpleNamespace(
        server=server,
        iframe_base_url="http://localhost",
        iframe_style="",
        iframe_attrs={},
        template_name="main",
        _template_name="trame__template_main",
    )


def test_secret_url_query():
    assert core.secret_url_query(SimpleNamespace()) == ""
    assert core.secret_url_query(SimpleNamespace(url_query_params={})) == ""
    assert (
        core.secret_url_query(SimpleNamespace(url_query_params={"secret": "a b&c"}))
        == "&secret=a+b%26c"
    )


@pytest.mark.parametrize(
    "builder",
    [
        core.iframe_url_builder_default,
        core.iframe_url_builder_serverproxy,
        core.iframe_url_builder_jupyter_hub,
        core.iframe_url_builder_jupyter_hub_host,
    ],
)
def test_iframe_url_includes_secret(builder, monkeypatch):
    monkeypatch.setenv("JUPYTERHUB_SERVICE_PREFIX", "/user/me/")

    src = builder(_layout({"secret": "my-token"}))["src"]
    assert src.endswith("&reconnect=auto&secret=my-token")

    # Older trame-server without url_query_params
    src = builder(_layout())["src"]
    assert src.endswith("&reconnect=auto")
    assert "secret" not in src

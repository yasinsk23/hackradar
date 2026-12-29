"""Small HTTP helper for discovery with a public-host guard (basic SSRF protection)."""

from __future__ import annotations

import ipaddress
import json
import socket
import urllib.error
import urllib.parse
import urllib.request

from app.config import settings

USER_AGENT = "HackRadarBot/1.0 (+https://github.com/yasinsk23/hackradar; student-opportunity-discovery)"


class FetchError(RuntimeError):
    pass


def is_public_http_url(url: str) -> bool:
    try:
        parsed = urllib.parse.urlparse(url)
    except ValueError:
        return False
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        return False
    host = parsed.hostname.lower()
    if host == "localhost" or host.endswith((".local", ".internal", ".localhost")):
        return False
    try:
        address = ipaddress.ip_address(host)
    except ValueError:
        return True
    return not (
        address.is_private
        or address.is_loopback
        or address.is_link_local
        or address.is_reserved
        or address.is_multicast
    )


def _assert_public_host(url: str) -> None:
    if not is_public_http_url(url):
        raise FetchError(f"Blocked non-public URL: {url}")
    host = urllib.parse.urlparse(url).hostname or ""
    try:
        infos = socket.getaddrinfo(host, None)
    except socket.gaierror:
        return  # Let the HTTP request report the DNS failure.
    for info in infos:
        try:
            address = ipaddress.ip_address(info[4][0])
        except ValueError:
            continue
        if address.is_private or address.is_loopback or address.is_link_local or address.is_reserved:
            raise FetchError(f"Blocked non-public address for host {host}")


def _request(
    url: str,
    accept: str,
    extra_headers: dict[str, str] | None = None,
    max_bytes: int | None = None,
) -> tuple[int, bytes, str]:
    _assert_public_host(url)
    headers = {"User-Agent": USER_AGENT, "Accept": accept, "Accept-Language": "en-US,en;q=0.9"}
    if extra_headers:
        headers.update(extra_headers)
    request = urllib.request.Request(url, headers=headers)
    try:
        with urllib.request.urlopen(request, timeout=settings.discovery_timeout_seconds) as response:
            body = response.read(max_bytes) if max_bytes else response.read()
            return response.status, body, response.geturl()
    except urllib.error.HTTPError as exc:
        raise FetchError(f"HTTP {exc.code} for {url}") from exc
    except (urllib.error.URLError, TimeoutError, OSError, ValueError) as exc:
        raise FetchError(f"Request failed for {url}: {exc}") from exc


def fetch_json(url: str) -> dict:
    _, body, _ = _request(url, "application/json, text/plain, */*")
    try:
        data = json.loads(body.decode("utf-8", "replace"))
    except json.JSONDecodeError as exc:
        raise FetchError(f"Invalid JSON from {url}") from exc
    if not isinstance(data, dict):
        raise FetchError(f"Unexpected JSON shape from {url}")
    return data


def fetch_text(url: str) -> str:
    _, body, _ = _request(url, "text/html,application/xhtml+xml")
    return body.decode("utf-8", "replace")


def check_link(url: str) -> tuple[bool, int | None, str | None]:
    """Check that a registration URL answers. Returns (ok, http_status, error)."""
    if not is_public_http_url(url):
        return False, None, "URL is not a public http(s) address"
    try:
        status, _, _ = _request(
            url,
            "text/html,application/xhtml+xml,*/*;q=0.8",
            extra_headers={"Range": "bytes=0-2047"},
            max_bytes=2048,
        )
        return 200 <= status < 400, status, None
    except FetchError as exc:
        return False, None, str(exc)[:200]

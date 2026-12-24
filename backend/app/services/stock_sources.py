import json
import os
import sqlite3
from collections.abc import Callable
from contextlib import closing
from datetime import UTC, datetime
from email.utils import parsedate_to_datetime
from math import ceil
from pathlib import Path
from tempfile import gettempdir
from time import monotonic, sleep, time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen


class StockSourceUnavailable(Exception):
    def __init__(self, retry_after: int, provider: str = ""):
        self.retry_after = retry_after
        self.provider = provider


def retry_delay(value: str | None) -> int:
    if value is None:
        return 60
    try:
        return max(60, int(value))
    except ValueError:
        try:
            return max(60, ceil(parsedate_to_datetime(value).timestamp() - time()))
        except (ValueError, TypeError, OverflowError):
            return 60


def fetch_bytes(url: str, user_agent: str, accept: str) -> bytes:
    request = Request(url, headers={"User-Agent": user_agent, "Accept": accept})
    with urlopen(request, timeout=12) as response:
        body = response.read(16 * 1024 * 1024 + 1)
    if len(body) > 16 * 1024 * 1024:
        raise ValueError("Stock data response is too large.")
    return body


def fetch_json(url: str, user_agent: str) -> dict:
    body = fetch_bytes(url, user_agent, "application/json")
    try:
        payload = json.loads(body)
    except ValueError:
        # GDELT can also return a throttle message with HTTP 200.
        if b"limit requests" in body[:512].lower():
            raise StockSourceUnavailable(60) from None
        raise
    if not isinstance(payload, dict):
        raise ValueError("Unexpected stock data response.")
    return payload


def cached_stock_data(
    provider: str,
    key: str,
    *,
    refresh_after: int,
    expire_after: int,
    min_interval: float,
    load: Callable[[], dict | list],
) -> tuple[dict | list, str, bool]:
    # A local database coordinates all workers using this file, including after a restart.
    database = os.getenv(
        "STOCK_CACHE_PATH", str(Path(gettempdir()) / "dev-playground-stocks.sqlite3")
    )
    with closing(sqlite3.connect(database, timeout=5)) as connection:
        connection.execute(
            """CREATE TABLE IF NOT EXISTS stock_cache (
                key TEXT PRIMARY KEY, payload TEXT NOT NULL, fetched_at REAL NOT NULL
            )"""
        )
        connection.execute(
            """CREATE TABLE IF NOT EXISTS stock_provider (
                name TEXT PRIMARY KEY, available_at REAL NOT NULL
            )"""
        )
        cache_key = f"{provider}:{key}"
        deadline = monotonic() + 1
        while True:
            with connection:
                connection.execute("BEGIN IMMEDIATE")
                now = time()
                cached = connection.execute(
                    "SELECT payload, fetched_at FROM stock_cache WHERE key = ?", (cache_key,)
                ).fetchone()
                if cached and now - cached[1] < refresh_after:
                    return cached_result(cached, stale=False)
                provider_state = connection.execute(
                    "SELECT available_at FROM stock_provider WHERE name = ?", (provider,)
                ).fetchone()
                delay = provider_state[0] - now if provider_state else 0
                if delay <= 0:
                    # Reserve the provider before opening the network call.
                    lease_until = now + 60
                    connection.execute(
                        "INSERT OR REPLACE INTO stock_provider VALUES (?, ?)",
                        (provider, lease_until),
                    )
                    break
                if cached and now - cached[1] < expire_after:
                    return cached_result(cached, stale=True)
                if monotonic() + delay > deadline:
                    raise StockSourceUnavailable(ceil(delay), provider)

            # A directory lookup can finish just before the next SEC request is allowed.
            # Release the database lock while waiting, then check the cache again.
            sleep(delay)

        cooldown = 0
        result = None
        try:
            result = load()
        except StockSourceUnavailable as error:
            cooldown = error.retry_after
        except HTTPError as error:
            cooldown = retry_delay(error.headers.get("Retry-After"))
            error.close()
        except (OSError, URLError, ValueError):
            cooldown = 60
        finally:
            finished_at = time()
            with connection:
                connection.execute(
                    "UPDATE stock_provider SET available_at = ? WHERE name = ? AND available_at = ?",
                    (max(now + min_interval, finished_at + cooldown), provider, lease_until),
                )
                if result is not None:
                    connection.execute(
                        "INSERT OR REPLACE INTO stock_cache VALUES (?, ?, ?)",
                        (cache_key, json.dumps(result), finished_at),
                    )
                    connection.execute(
                        "DELETE FROM stock_cache WHERE fetched_at < ?", (finished_at - 7 * 86400,)
                    )

        if result is not None:
            return result, datetime.fromtimestamp(finished_at, UTC).isoformat(), False
        if cached and finished_at - cached[1] < expire_after:
            return cached_result(cached, stale=True)
        raise StockSourceUnavailable(cooldown, provider)


def cached_result(row: tuple[str, float], *, stale: bool) -> tuple[dict | list, str, bool]:
    payload, fetched_at = row
    return json.loads(payload), datetime.fromtimestamp(fetched_at, UTC).isoformat(), stale

from datetime import UTC, datetime, timedelta
from email.utils import format_datetime
from urllib.error import HTTPError
from urllib.parse import parse_qs, urlsplit

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services import stock_fallbacks, stock_sources, stocks


def test_public_stock_lookup_returns_article_shares_and_enforces_limits(monkeypatch, tmp_path):
    monkeypatch.setenv("STOCK_CACHE_PATH", str(tmp_path / "stocks.sqlite3"))
    current_time = [1_800_000_000.0]
    monkeypatch.setattr(stock_sources, "time", lambda: current_time[0])
    requests = []

    def provider(url, user_agent):
        if "sec.gov" in url:
            return {
                "data": [
                    [320193, "Apple Inc.", "AAPL", "Nasdaq"],
                    [789019, "Microsoft Corp", "MSFT", "Nasdaq"],
                ]
            }
        requests.append(parse_qs(urlsplit(url).query))
        if len(requests) > 1:
            raise HTTPError(url, 429, "Slow down", {"Retry-After": "180"}, None)
        return {
            "tonechart": [{"bin": 3, "count": 34}, {"bin": 1, "count": 11}, {"bin": -2, "count": 5}]
        }

    monkeypatch.setattr(stocks, "fetch_json", provider)
    monkeypatch.setattr(
        stock_fallbacks, "yahoo_headlines",
        lambda ticker: {"positive": 0, "neutral": 0, "negative": 10},
    )
    with TestClient(app) as client:
        matches = client.get("/api/stocks/search", params={"q": "apple"}).json()
        assert [company["symbol"] for company in matches] == ["NASDAQ:AAPL"]

        initial = client.get("/api/stocks/AAPL/sentiment").json()
        assert initial["article_count"] == 50
        assert initial["distribution"] == {"positive": 68.0, "neutral": 22.0, "negative": 10.0}
        assert initial["score_percent"] == 58.0
        assert requests[0]["mode"] == ["tonechart"]
        assert requests[0]["timespan"] == ["7d"]
        assert client.get("/api/stocks/AAPL/sentiment").json() == initial

        fallback = client.get("/api/stocks/MSFT/sentiment")
        assert fallback.status_code == 200
        assert fallback.json()["headlines"] is True
        assert fallback.json()["score_percent"] == -100.0
        assert len(requests) == 1

        current_time[0] += 3601
        stale = client.get("/api/stocks/AAPL/sentiment").json()
        assert stale == {**initial, "stale": True}
        fallback = client.get("/api/stocks/MSFT/sentiment")
        assert fallback.status_code == 200
        assert client.get("/api/stocks/MSFT/sentiment").json() == fallback.json()
        assert len(requests) == 2
        assert client.get("/api/stocks/UNKNOWN/sentiment").status_code == 404

        with pytest.raises(stock_sources.StockSourceUnavailable) as limited:
            stock_sources.cached_stock_data(
                "gdelt", "another-company", refresh_after=3600, expire_after=86400,
                min_interval=6, load=lambda: {},
            )
        assert limited.value.retry_after == 180


def test_sec_revenue_waits_for_directory_request_spacing(monkeypatch, tmp_path):
    monkeypatch.setenv("STOCK_CACHE_PATH", str(tmp_path / "stocks.sqlite3"))
    now = [1_800_000_000.0]
    monkeypatch.setattr(stock_sources, "time", lambda: now[0])

    def wait(delay):
        now[0] += delay

    def provider(url, user_agent):
        if "companyfacts" in url:
            assert now[0] == 1_800_000_000.25
            return {"cik": 320193, "facts": {}}
        return {"data": [[320193, "Apple Inc.", "AAPL", "Nasdaq"]]}

    monkeypatch.setattr(stock_sources, "sleep", wait)
    monkeypatch.setattr(stocks, "fetch_json", provider)
    with TestClient(app) as client:
        response = client.get("/api/stocks/AAPL/fundamentals")
        assert response.status_code == 200
        assert response.json() == {"annual_revenue": None, "stale": False}


def test_sentiment_requires_coverage_and_rounds_to_one_hundred_percent():
    scarce = stocks.sentiment_distribution({"tonechart": {"bins": [{"bin": -1, "count": 4}]}})
    assert scarce == {"article_count": 4, "distribution": None, "score_percent": None}

    even = stocks.sentiment_distribution(
        {"tonechart": [{"bin": 2, "count": 2}, {"bin": 0, "count": 2}, {"bin": -2, "count": 2}]}
    )
    assert even["distribution"] == {"positive": 33.4, "neutral": 33.3, "negative": 33.3}


def test_provider_outages_use_verified_listings_and_fallback_data(monkeypatch, tmp_path):
    monkeypatch.setenv("STOCK_CACHE_PATH", str(tmp_path / "stocks.sqlite3"))

    def unavailable(url, user_agent):
        raise HTTPError(url, 403, "Forbidden", {}, None)

    def feed(url, user_agent, accept):
        if "nasdaqlisted" in url:
            return (
                b"Symbol|Security Name|Test Issue|ETF\n"
                b"AAPL|Apple Inc. - Common Stock|N|N\n"
                b"FAKE|Test Stock|Y|N\n"
            )
        if "otherlisted" in url:
            return (
                b"CQS Symbol|Security Name|Exchange|Test Issue|ETF\n"
                b"BRK.B|Berkshire Hathaway Inc.|N|N|N\n"
            )
        now = datetime.now(UTC)
        titles = ["Great", "Excellent", "Bad", "Terrible", "Apple", "Apple"]
        items = [
            f"<item><title>{title}</title><pubDate>{format_datetime(now)}</pubDate></item>"
            for title in titles
        ]
        old = format_datetime(now - timedelta(days=8))
        items.append(f"<item><title>Good</title><pubDate>{old}</pubDate></item>")
        return f"<rss><channel>{''.join(items)}</channel></rss>".encode()

    def revenue_series(url, user_agent):
        rows = [
            {
                "periodType": "12M",
                "asOfDate": f"{year}-09-30",
                "currencyCode": "USD",
                "reportedValue": {"raw": value},
            }
            for year, value in [(2025, 100), (2026, 120)]
        ]
        return {"timeseries": {"result": [{"annualOperatingRevenue": rows}]}}

    monkeypatch.setattr(stocks, "fetch_json", unavailable)
    monkeypatch.setattr(stock_fallbacks, "fetch_bytes", feed)
    monkeypatch.setattr(stock_fallbacks, "fetch_json", revenue_series)
    with TestClient(app) as client:
        search = "/api/stocks/search"
        assert client.get(search, params={"q": "Apple"}).json()[0]["symbol"] == "NASDAQ:AAPL"
        assert client.get(search, params={"q": "NYSE:BRK.B"}).json()[0]["ticker"] == "BRK-B"
        assert client.get(search, params={"q": "NYSE:AAPL"}).json() == []
        assert client.get(search, params={"q": "NASDAQ:FAKE"}).json() == []
        assert client.get("/api/stocks/FAKE/fundamentals").status_code == 404
        assert client.get("/api/stocks/FAKE/sentiment").status_code == 404

        revenue = client.get("/api/stocks/AAPL/fundamentals").json()
        assert revenue["annual_revenue"] == 120
        assert revenue["operating_revenue"] is True
        assert revenue["growth_percent"] == 20

        sentiment = client.get("/api/stocks/AAPL/sentiment").json()
        assert sentiment["headlines"] is True
        assert sentiment["article_count"] == 5
        assert sentiment["distribution"] == {"positive": 40, "neutral": 20, "negative": 40}


def test_reported_revenue_uses_annual_period_and_latest_comparative_filing():
    def fact(start, end, value, filed):
        return {
            "start": start, "end": end, "val": value, "form": "10-K", "filed": filed,
            "accn": "0000320193-26-000001",
        }

    rows = [
        fact("2023-10-01", "2024-09-28", 100, "2024-11-01"),
        fact("2023-10-01", "2024-09-28", 120, "2025-11-01"),
        fact("2024-09-29", "2025-09-27", 150, "2025-11-01"),
        fact("2025-06-29", "2025-09-27", 40, "2025-11-01"),
    ]
    facts = {"us-gaap": {"Revenues": {"units": {"USD": rows}}}}
    result = stocks.annual_revenue({"cik": 320193, "facts": facts})
    assert result["annual_revenue"] == 150
    assert result["growth_percent"] == 25.0
    assert result["period_end"] == "2025-09-27"

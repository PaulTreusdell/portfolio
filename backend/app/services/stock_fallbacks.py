import csv
import re
from datetime import UTC, date, datetime, timedelta
from email.utils import parsedate_to_datetime
from functools import lru_cache
from math import isfinite
from urllib.parse import urlencode
from xml.etree.ElementTree import ParseError

from defusedxml import ElementTree
from defusedxml.common import DefusedXmlException
from vaderSentiment.vaderSentiment import SentimentIntensityAnalyzer

from app.services.stock_sources import fetch_bytes, fetch_json

USER_AGENT = "Dev Playground Stock Research https://github.com/PaulTreusdell"


def nasdaq_directory() -> list[dict]:
    companies = []
    for filename in ("nasdaqlisted", "otherlisted"):
        url = f"https://www.nasdaqtrader.com/dynamic/SymDir/{filename}.txt"
        body = fetch_bytes(url, USER_AGENT, "text/plain")
        rows = csv.DictReader(body.decode("utf-8-sig").splitlines(), delimiter="|")
        count = len(companies)
        for row in rows:
            if row.get("Test Issue") != "N" or row.get("ETF") != "N":
                continue
            if filename == "nasdaqlisted":
                exchange = "NASDAQ"
                ticker = row.get("Symbol")
            else:
                exchange = {"N": "NYSE", "A": "AMEX"}.get(row.get("Exchange"))
                ticker = row.get("CQS Symbol")
            if not exchange or not ticker or not row.get("Security Name"):
                continue
            if not re.fullmatch(r"[A-Z0-9][A-Z0-9.-]{0,14}", ticker):
                continue
            name = row["Security Name"].split(" - ")[0]
            name = re.sub(r"\s+(?:Common Stock|Ordinary Shares)$", "", name).strip()
            companies.append({
                "name": name,
                "ticker": ticker.replace(".", "-"),
                "symbol": f"{exchange}:{ticker.replace('-', '.')}",
                "cik": None,
            })
        if len(companies) == count:
            raise ValueError(f"Empty Nasdaq Trader directory: {filename}")
    return companies


def yahoo_revenue(ticker: str) -> dict:
    now = datetime.now(UTC)
    params = urlencode({
        "symbol": ticker,
        "type": "annualTotalRevenue,annualOperatingRevenue",
        "period1": int((now - timedelta(days=5 * 365)).timestamp()),
        "period2": int(now.timestamp()),
    })
    base = "https://query1.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries"
    payload = fetch_json(f"{base}/{ticker}?{params}", USER_AGENT)
    try:
        series = payload["timeseries"]["result"]
        periods = {}
        for field in ("annualOperatingRevenue", "annualTotalRevenue"):
            for result in series:
                for row in result.get(field, []):
                    if row["periodType"] != "12M":
                        continue
                    end = date.fromisoformat(row["asOfDate"])
                    currency = row["currencyCode"]
                    value = row["reportedValue"]["raw"]
                    if re.fullmatch(r"[A-Z]{3}", currency) and isfinite(value):
                        periods[end] = (field, currency, value)
    except (KeyError, TypeError, AttributeError) as error:
        raise ValueError("Invalid Yahoo Finance revenue series.") from error

    if not periods:
        return {"annual_revenue": None}

    end = max(periods)
    field, currency, revenue = periods[end]
    growth = None
    for previous_end, (previous_field, previous_currency, previous) in periods.items():
        if not 340 <= (end - previous_end).days <= 385:
            continue
        if previous_field == field and previous_currency == currency and previous > 0:
            growth = round((revenue / previous - 1) * 100, 2)

    return {
        "annual_revenue": revenue,
        "currency": currency,
        "period_end": end.isoformat(),
        "growth_percent": growth,
        "operating_revenue": field == "annualOperatingRevenue",
        "source_url": f"https://finance.yahoo.com/quote/{ticker}/financials/",
    }


@lru_cache(maxsize=1)
def headline_analyzer() -> SentimentIntensityAnalyzer:
    return SentimentIntensityAnalyzer()


def yahoo_headlines(ticker: str) -> dict[str, int]:
    params = urlencode({"s": ticker, "region": "US", "lang": "en-US"})
    url = f"https://feeds.finance.yahoo.com/rss/2.0/headline?{params}"
    body = fetch_bytes(url, USER_AGENT, "application/rss+xml")
    try:
        channel = ElementTree.fromstring(body).find("channel")
    except (ParseError, DefusedXmlException) as error:
        raise ValueError("Invalid Yahoo Finance feed.") from error
    if channel is None:
        raise ValueError("Missing Yahoo Finance news channel.")

    now = datetime.now(UTC)
    headlines = set()
    for item in channel.findall("item"):
        title = item.findtext("title", "").strip()
        try:
            published = parsedate_to_datetime(item.findtext("pubDate", ""))
        except (TypeError, ValueError, OverflowError):
            continue
        if title and published.tzinfo and now - timedelta(days=7) <= published <= now:
            headlines.add(title)

    counts = {"positive": 0, "neutral": 0, "negative": 0}
    for title in headlines:
        score = headline_analyzer().polarity_scores(title)["compound"]
        if score >= 0.05:
            counts["positive"] += 1
        elif score <= -0.05:
            counts["negative"] += 1
        else:
            counts["neutral"] += 1
    return counts

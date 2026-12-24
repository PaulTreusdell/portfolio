import os
import re
from datetime import date
from urllib.error import HTTPError
from urllib.parse import urlencode

from app.services import stock_fallbacks
from app.services.stock_sources import StockSourceUnavailable, cached_stock_data, fetch_json

DAY = 86400
EXCHANGES = {"Nasdaq": "NASDAQ", "NYSE": "NYSE", "NYSE American": "AMEX", "NYSE MKT": "AMEX"}
REVENUE_TAGS = (
    "RevenueFromContractWithCustomerExcludingAssessedTax",
    "RevenueFromContractWithCustomerIncludingAssessedTax",
    "Revenues",
    "SalesRevenueNet",
    "Revenue",
)
ANNUAL_FORMS = {"10-K", "20-F", "40-F"}
NEWS_NAMES = {
    1018724: "Amazon",
    1652044: "Google",
    1326801: "Meta Platforms",
    320193: "Apple",
}


def sec_json(url: str) -> dict:
    user_agent = os.getenv("SEC_USER_AGENT") or (
        "Dev Playground Portfolio https://github.com/PaulTreusdell"
    )
    return fetch_json(url, user_agent)


def load_companies() -> list[dict]:
    payload = sec_json("https://www.sec.gov/files/company_tickers_exchange.json")
    companies = []
    for cik, company, ticker, exchange in payload.get("data", []):
        if exchange in EXCHANGES and re.fullmatch(r"[A-Z0-9][A-Z0-9.-]{0,14}", ticker):
            companies.append(
                {
                    "cik": cik,
                    "name": company,
                    "ticker": ticker,
                    "symbol": f"{EXCHANGES[exchange]}:{ticker.replace('-', '.')}",
                }
            )
    if not companies:
        raise ValueError("The SEC company directory is empty.")
    return companies


def companies() -> list[dict]:
    try:
        directory, _, _ = cached_stock_data(
            "sec", "directory", refresh_after=DAY, expire_after=7 * DAY,
            min_interval=0.25, load=load_companies,
        )
    except StockSourceUnavailable:
        directory, _, _ = cached_stock_data(
            "nasdaq", "directory", refresh_after=DAY, expire_after=7 * DAY,
            min_interval=1, load=stock_fallbacks.nasdaq_directory,
        )
    return directory


def search_companies(query: str) -> list[dict]:
    company_query = re.sub(r"[^\w]+", " ", query.casefold()).strip()
    symbol_query = query.upper().replace(".", "-")
    if ":" in query:
        return [
            company for company in companies()
            if company["symbol"].replace(".", "-") == symbol_query
        ]

    def rank(company: dict) -> int:
        ticker = company["ticker"]
        name = re.sub(r"[^\w]+", " ", company["name"].casefold())
        if ticker == symbol_query:
            return 0
        if ticker.startswith(symbol_query):
            return 1
        if company_query and name.startswith(company_query):
            return 2
        if company_query and company_query in name:
            return 3
        return 4

    matches = [(rank(company), company) for company in companies()]
    matches.sort(key=lambda match: match[0])
    return [company for score, company in matches if score < 4][:10]


def annual_revenue(payload: dict) -> dict:
    by_period = {}
    facts = payload.get("facts", {})
    for taxonomy in ("us-gaap", "ifrs-full"):
        for priority, tag in enumerate(REVENUE_TAGS):
            units = facts.get(taxonomy, {}).get(tag, {}).get("units", {})
            for currency, entries in units.items():
                if not re.fullmatch(r"[A-Z]{3}", currency):
                    continue
                for entry in entries:
                    if entry.get("form", "").removesuffix("/A") not in ANNUAL_FORMS:
                        continue
                    if not entry.get("start") or not entry.get("end"):
                        continue
                    start = date.fromisoformat(entry["start"])
                    end = date.fromisoformat(entry["end"])
                    if not 340 <= (end - start).days <= 385:
                        continue
                    # Prefer the standard revenue tag, then the latest filing of that value.
                    preference = (-priority, entry.get("filed", ""))
                    key = (end, currency)
                    if key not in by_period or preference > by_period[key][0]:
                        by_period[key] = (preference, entry)

    if not by_period:
        return {"annual_revenue": None}

    end, currency = max(by_period, key=lambda period: (period[0], by_period[period][0]))
    _, latest = by_period[(end, currency)]
    earlier = [
        (other_end, entry)
        for (other_end, unit), (_, entry) in by_period.items()
        if unit == currency and 340 <= (end - other_end).days <= 385
    ]
    growth = None
    if earlier:
        _, previous = max(earlier, key=lambda period: period[0])
        if previous["val"] > 0:
            growth = round((latest["val"] / previous["val"] - 1) * 100, 2)
    return {
        "annual_revenue": latest["val"],
        "currency": currency,
        "period_end": latest["end"],
        "growth_percent": growth,
        "filing_url": f"https://www.sec.gov/Archives/edgar/data/{payload['cik']}/"
        f"{latest['accn'].replace('-', '')}/{latest['accn']}-index.htm",
    }


def sec_fundamentals(cik: int) -> dict:
    def load() -> dict:
        try:
            return annual_revenue(
                sec_json(f"https://data.sec.gov/api/xbrl/companyfacts/CIK{cik:010d}.json")
            )
        except HTTPError as error:
            if error.code != 404:
                raise
            error.close()
            return {"annual_revenue": None}
        except (KeyError, TypeError) as error:
            raise ValueError("Invalid SEC company facts.") from error

    result, _, stale = cached_stock_data(
        "sec", f"fundamentals:{cik}", refresh_after=DAY, expire_after=7 * DAY,
        min_interval=0.25, load=load,
    )
    return {**result, "stale": stale}


def fundamentals(company: dict) -> dict:
    if company["cik"] is not None:
        try:
            return sec_fundamentals(company["cik"])
        except StockSourceUnavailable:
            pass

    ticker = company["ticker"]
    result, _, stale = cached_stock_data(
        "yahoo", f"revenue:{ticker}", refresh_after=DAY, expire_after=7 * DAY,
        min_interval=0.5, load=lambda: stock_fallbacks.yahoo_revenue(ticker),
    )
    return {**result, "stale": stale}


def company_news_query(company: dict) -> str:
    name = NEWS_NAMES.get(company["cik"], company["name"].split("/")[0])
    name = re.sub(r"[^\w &'-]", " ", name)
    name = re.sub(
        r"(?:\s+(?:inc|corporation|corp|company|co|plc|ltd|limited))+$",
        "", " ".join(name.split()), flags=re.IGNORECASE,
    )
    if len(name) < 3:
        name = " ".join(re.findall(r"\w+", company["name"].split("/")[0]))
    # A finance context reduces irrelevant matches for names such as Apple and Shell.
    return finance_news_query(name)


def finance_news_query(name: str) -> str:
    return f'"{name}" (stock OR shares OR earnings OR revenue OR investors)'


def sentiment_distribution(payload: dict) -> dict:
    bins = payload.get("tonechart")
    if isinstance(bins, dict):
        bins = bins.get("bins")
    if not isinstance(bins, list):
        raise ValueError("GDELT did not return article counts.")

    counts = {"positive": 0, "neutral": 0, "negative": 0}
    for bucket in bins:
        try:
            tone = float(bucket["bin"])
            count = int(bucket["count"])
        except (KeyError, TypeError, ValueError, OverflowError) as error:
            raise ValueError("GDELT returned an invalid tone bucket.") from error
        if not -100 <= tone <= 100 or count < 0:
            raise ValueError("GDELT returned an invalid tone bucket.")
        if tone > 1:
            counts["positive"] += count
        elif tone < -1:
            counts["negative"] += count
        else:
            counts["neutral"] += count

    return summarize_sentiment(counts)


def summarize_sentiment(counts: dict[str, int]) -> dict:
    article_count = sum(counts.values())
    if article_count < 5:
        return {"article_count": article_count, "distribution": None, "score_percent": None}

    # Allocate tenths by largest remainder so the displayed shares add up to 100.0%.
    tenths = {}
    remainders = {}
    for label, count in counts.items():
        tenths[label], remainders[label] = divmod(count * 1000, article_count)
    unallocated = 1000 - sum(tenths.values())
    for label in sorted(counts, key=remainders.get, reverse=True)[:unallocated]:
        tenths[label] += 1

    return {
        "article_count": article_count,
        "distribution": {label: share / 10 for label, share in tenths.items()},
        "score_percent": (tenths["positive"] - tenths["negative"]) / 10,
    }


def sentiment(company: dict) -> dict:
    ticker = company["ticker"]
    identifier = company["cik"] or ticker

    def load() -> dict:
        params = urlencode(
            {
                "query": company_news_query(company),
                "mode": "tonechart",
                "format": "json",
                "timespan": "7d",
            }
        )
        payload = fetch_json(
            f"https://api.gdeltproject.org/api/v2/doc/doc?{params}",
            "Dev Playground Stock Research",
        )
        return sentiment_distribution(payload)

    try:
        result, updated_at, stale = cached_stock_data(
            "gdelt", f"tone:{identifier}", refresh_after=3600, expire_after=DAY,
            min_interval=6, load=load,
        )
    except StockSourceUnavailable:
        result, updated_at, stale = cached_stock_data(
            "yahoo-news", f"headlines:{ticker}", refresh_after=3600, expire_after=DAY,
            min_interval=0.5,
            load=lambda: summarize_sentiment(stock_fallbacks.yahoo_headlines(ticker)),
        )
        result = {**result, "headlines": True}
    return {**result, "updated_at": updated_at, "stale": stale}

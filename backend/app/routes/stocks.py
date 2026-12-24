from typing import Annotated

from fastapi import APIRouter, HTTPException, Path, Query

from app.services import stocks

router = APIRouter()
Ticker = Annotated[str, Path(pattern=r"^[A-Z0-9][A-Z0-9.-]{0,14}$")]


def get_company(ticker: str) -> dict:
    for company in stocks.companies():
        if company["ticker"] == ticker:
            return company
    raise HTTPException(status_code=404, detail="This ticker is outside the stock directory.")


@router.get("/search")
def search(q: Annotated[str, Query(min_length=1, max_length=90)]) -> list[dict]:
    query = q.strip()
    return stocks.search_companies(query) if query else []


@router.get("/{ticker}/fundamentals")
def fundamentals(ticker: Ticker) -> dict:
    return stocks.fundamentals(get_company(ticker))


@router.get("/{ticker}/sentiment")
def sentiment(ticker: Ticker) -> dict:
    return stocks.sentiment(get_company(ticker))

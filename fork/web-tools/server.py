"""FORK(web-tools): free web search and page reading for local models, over MCP.

Two tools, no LLM anywhere: `web_search` asks SearXNG and returns a compact ranked list;
`web_fetch` reads one page or PDF as clean Markdown, in slices. Outputs stay small because a
local model's context is mostly its own reasoning.

Fallbacks for `web_fetch`: FlareSolverr when a site answers with a challenge or 403/429/503,
and a Playwright server (optional) when the extracted text is nearly empty (JavaScript pages).
Private, loopback and link-local destinations are refused unless allow-listed.
"""

from __future__ import annotations

import asyncio
import io
import ipaddress
import os
import re
import socket
import time
from collections import OrderedDict
from dataclasses import dataclass
from urllib.parse import parse_qsl, urlencode, urljoin, urlsplit, urlunsplit

import httpx
import trafilatura
from mcp.server.fastmcp import FastMCP
from mcp.types import ToolAnnotations

SEARXNG_URL = os.environ.get("SEARXNG_URL", "http://searxng:8080").rstrip("/")
FLARESOLVERR_URL = os.environ.get("FLARESOLVERR_URL", "http://flaresolverr:8191/v1")
PLAYWRIGHT_WS = os.environ.get("PLAYWRIGHT_WS", "").strip()
SEARCH_TIMEOUT = float(os.environ.get("SEARCH_TIMEOUT", "15"))
FETCH_TIMEOUT = float(os.environ.get("FETCH_TIMEOUT", "30"))
SOLVER_TIMEOUT = float(os.environ.get("SOLVER_TIMEOUT", "120"))
MAX_DOWNLOAD = int(os.environ.get("MAX_DOWNLOAD_BYTES", str(15 * 1024 * 1024)))
CACHE_TTL = float(os.environ.get("CACHE_TTL_SECONDS", "900"))
CACHE_SIZE = int(os.environ.get("CACHE_ENTRIES", "128"))
# Hosts, IPs or CIDRs that may be fetched even though they are private, e.g. "192.168.42.10,wiki.lan".
ALLOW = [entry.strip() for entry in os.environ.get("ALLOW_PRIVATE", "").split(",") if entry.strip()]
USER_AGENT = os.environ.get(
    "USER_AGENT",
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/131.0 Safari/537.36",
)
SNIPPET_CHARS = 240
MIN_TEXT_CHARS = 200
MAX_REDIRECTS = 5
TRACKING = re.compile(r"^(utm_|fbclid$|gclid$|mc_|ref$|ref_src$)")
CHALLENGE = re.compile(
    r"just a moment\.\.\.|cf-browser-verification|cf-chl-|challenge-platform|attention required! \| cloudflare",
    re.I,
)

mcp = FastMCP(
    "web",
    instructions=(
        "Web research without any API key. To answer a question that needs current or outside "
        "information: call web_search once or twice with precise queries, read the 1-3 most relevant "
        "results with web_fetch, then answer and cite the URLs you used."
    ),
    host="0.0.0.0",
    port=int(os.environ.get("PORT", "8000")),
    stateless_http=True,
    json_response=True,
)


# --- small TTL cache --------------------------------------------------------------------------

class TtlCache:
    def __init__(self, ttl: float, size: int) -> None:
        self.ttl, self.size = ttl, size
        self.items: OrderedDict[str, tuple[float, object]] = OrderedDict()

    def get(self, key: str):
        hit = self.items.get(key)
        if not hit or hit[0] < time.monotonic():
            self.items.pop(key, None)
            return None
        self.items.move_to_end(key)
        return hit[1]

    def put(self, key: str, value: object) -> None:
        self.items[key] = (time.monotonic() + self.ttl, value)
        self.items.move_to_end(key)
        while len(self.items) > self.size:
            self.items.popitem(last=False)


search_cache = TtlCache(min(CACHE_TTL, 300), CACHE_SIZE)
page_cache = TtlCache(CACHE_TTL, CACHE_SIZE)


# --- SSRF guard -------------------------------------------------------------------------------

class Refused(Exception):
    pass


def _allowed(host: str, address: ipaddress._BaseAddress) -> bool:
    for entry in ALLOW:
        if entry.lower() == host.lower():
            return True
        try:
            if address in ipaddress.ip_network(entry, strict=False):
                return True
        except ValueError:
            continue
    return False


def _public(address: ipaddress._BaseAddress) -> bool:
    if isinstance(address, ipaddress.IPv6Address) and address.ipv4_mapped:
        address = address.ipv4_mapped
    return not (
        address.is_private
        or address.is_loopback
        or address.is_link_local
        or address.is_multicast
        or address.is_reserved
        or address.is_unspecified
    )


async def check_url(url: str) -> str:
    """Raises Refused unless the URL is http(s) and every address it resolves to is public."""
    parts = urlsplit(url.strip())
    if parts.scheme not in ("http", "https") or not parts.hostname:
        raise Refused("Only http(s) URLs with a host can be fetched.")
    if parts.username or parts.password:
        raise Refused("URLs with credentials are refused.")
    host = parts.hostname
    port = parts.port or (443 if parts.scheme == "https" else 80)
    try:
        infos = await asyncio.get_running_loop().getaddrinfo(host, port, type=socket.SOCK_STREAM)
    except socket.gaierror as error:
        raise Refused(f"Cannot resolve {host}: {error.strerror}") from error
    for info in infos:
        address = ipaddress.ip_address(info[4][0])
        if not _public(address) and not _allowed(host, address):
            raise Refused(
                f"{host} resolves to a private or local address ({address}); "
                "it is refused unless listed in ALLOW_PRIVATE."
            )
    return urlunsplit(parts)


# --- search -----------------------------------------------------------------------------------

def normalize(url: str) -> str:
    parts = urlsplit(url)
    host = (parts.hostname or "").lower().removeprefix("www.")
    query = urlencode([(k, v) for k, v in parse_qsl(parts.query) if not TRACKING.match(k)])
    return f"{host}{parts.path.rstrip('/')}?{query}".rstrip("?")


def clip(text: str, limit: int) -> str:
    text = re.sub(r"\s+", " ", text or "").strip()
    return text if len(text) <= limit else text[: limit - 1].rstrip() + "…"


def format_results(query: str, page: int, data: dict, max_results: int) -> str:
    seen: set[str] = set()
    lines: list[str] = []
    for answer in (data.get("answers") or [])[:2]:
        text = answer.get("answer") if isinstance(answer, dict) else answer
        if text:
            lines.append(f"Answer: {clip(str(text), 300)}")
    rank = 0
    for result in data.get("results") or []:
        url = result.get("url") or ""
        parts = urlsplit(url)
        # Some engines (SearXNG's brave) return host-less redirect links such as "http:///go/v1/...".
        if parts.scheme not in ("http", "https") or not parts.hostname:
            continue
        key = normalize(url)
        if key in seen:
            continue
        seen.add(key)
        rank += 1
        meta = []
        date = (result.get("publishedDate") or "")[:10]
        if date:
            meta.append(date)
        engines = result.get("engines") or []
        if engines:
            meta.append(", ".join(engines[:3]))
        lines.append(f"{rank}. {clip(result.get('title') or url, 120)}\n   {url}")
        if meta:
            lines[-1] += f"\n   [{' · '.join(meta)}]"
        snippet = clip(result.get("content") or "", SNIPPET_CHARS)
        if snippet:
            lines[-1] += f"\n   {snippet}"
        if rank >= max_results:
            break
    if rank == 0:
        lines.append("No results. Try other words, English, or a wider time_range.")
    else:
        lines.append("Next: web_fetch(url) on the 1-3 most relevant results, then cite their URLs.")
    return f'Search: "{query}" (page {page})\n' + "\n".join(lines)


@mcp.tool(
    annotations=ToolAnnotations(title="Web search", readOnlyHint=True, openWorldHint=True),
)
async def web_search(
    query: str,
    max_results: int = 8,
    language: str = "auto",
    time_range: str | None = None,
    categories: str = "general",
    page: int = 1,
) -> str:
    """Search the web (free, no API key). Returns a short ranked list: title, URL, date, snippet.

    Use precise keywords; English often finds more. Snippets are not enough to answer: read the
    1-3 most relevant results with web_fetch, then answer citing their URLs.
    language: "auto", "fr", "en"... time_range: null, "day", "week", "month" or "year" (use it for
    news and "this week" questions). categories: "general", "news", "it", "science"...
    max_results: 1-20. page: 2+ for more results.
    """
    max_results = max(1, min(int(max_results), 20))
    page = max(1, int(page))
    params = {"q": query, "format": "json", "language": language or "auto", "categories": categories,
              "pageno": page}
    if time_range in ("day", "week", "month", "year"):
        params["time_range"] = time_range
    key = repr(sorted(params.items())) + str(max_results)
    cached = search_cache.get(key)
    if cached:
        return cached
    try:
        async with httpx.AsyncClient(timeout=SEARCH_TIMEOUT) as client:
            response = await client.get(f"{SEARXNG_URL}/search", params=params)
            response.raise_for_status()
            data = response.json()
    except (httpx.HTTPError, ValueError) as error:
        return f"Search failed ({type(error).__name__}): {error}. Try again or rephrase."
    text = format_results(query, page, data, max_results)
    search_cache.put(key, text)
    return text


# --- fetch ------------------------------------------------------------------------------------

@dataclass
class Page:
    url: str
    title: str
    date: str
    text: str
    via: str


class Blocked(Exception):
    pass


async def download(url: str) -> tuple[str, str, bytes]:
    """GET with redirects checked hop by hop. Returns (final url, content type, body)."""
    headers = {"User-Agent": USER_AGENT, "Accept-Language": "fr,en;q=0.8",
               "Accept": "text/html,application/xhtml+xml,application/pdf,*/*;q=0.8"}
    async with httpx.AsyncClient(timeout=FETCH_TIMEOUT, follow_redirects=False, headers=headers) as client:
        current = url
        for _ in range(MAX_REDIRECTS + 1):
            current = await check_url(current)
            async with client.stream("GET", current) as response:
                if response.is_redirect and response.headers.get("location"):
                    current = urljoin(current, response.headers["location"])
                    continue
                if response.status_code in (403, 429, 503):
                    raise Blocked(f"HTTP {response.status_code}")
                if response.status_code >= 400:
                    raise ValueError(f"HTTP {response.status_code} {response.reason_phrase}".strip())
                body = bytearray()
                async for chunk in response.aiter_bytes():
                    body.extend(chunk)
                    if len(body) > MAX_DOWNLOAD:
                        raise ValueError(f"Larger than {MAX_DOWNLOAD // 1024 // 1024} MB.")
                kind = response.headers.get("content-type", "").split(";")[0].strip().lower()
                return str(response.url), kind, bytes(body)
        raise ValueError("Too many redirects.")


async def solve(url: str) -> tuple[str, str]:
    """FlareSolverr renders the page through its browser; returns (final url, html)."""
    async with httpx.AsyncClient(timeout=SOLVER_TIMEOUT + 10) as client:
        response = await client.post(
            FLARESOLVERR_URL,
            json={"cmd": "request.get", "url": url, "maxTimeout": int(SOLVER_TIMEOUT * 1000)},
        )
        data = response.json()
    if data.get("status") != "ok":
        raise ValueError(f"FlareSolverr: {data.get('message', 'failed')}")
    solution = data["solution"]
    return solution.get("url") or url, solution.get("response") or ""


async def render(url: str) -> tuple[str, str]:
    """Playwright server renders JavaScript pages; returns (final url, html)."""
    from playwright.async_api import async_playwright

    async with async_playwright() as playwright:
        browser = await playwright.chromium.connect(PLAYWRIGHT_WS, timeout=10_000)
        try:
            page = await browser.new_page(user_agent=USER_AGENT)
            await page.goto(url, wait_until="networkidle", timeout=int(FETCH_TIMEOUT * 1000))
            return page.url, await page.content()
        finally:
            await browser.close()


def pdf_text(body: bytes) -> tuple[str, str]:
    from pypdf import PdfReader

    reader = PdfReader(io.BytesIO(body))
    title = ""
    try:
        title = (reader.metadata.title or "") if reader.metadata else ""
    except Exception:
        title = ""
    pages = []
    for number, page in enumerate(reader.pages, start=1):
        text = (page.extract_text() or "").strip()
        if text:
            pages.append(f"## Page {number}\n\n{text}")
    return title, "\n\n".join(pages)


# Footnote markers and wiki edit links cost tokens and carry nothing for the model.
NOISE = re.compile(
    r"<sup>.*?</sup>|^\\\[(?:edit|modifier(?: \| modifier le code)?|bearbeiten|editar)\\\]\s*$",
    re.I | re.M,
)


TABLE_LINE = re.compile(r"^\s*\|")
SEPARATOR_CELL = re.compile(r"^:?-{3,}:?$")
PIPE = re.compile(r"(?<!\\)\|")


def _cells(line: str) -> list[str]:
    body = line.strip()
    if body.startswith("|"):
        body = body[1:]
    if body.endswith("|") and not body.endswith("\\|"):
        body = body[:-1]
    return [cell.strip() for cell in PIPE.split(body)]


def _is_separator(row: list[str]) -> bool:
    return any(row) and all(SEPARATOR_CELL.match(cell) for cell in row if cell)


def _compact_table(block: list[str]) -> list[str]:
    """Wide wiki tables come out with dozens of empty columns: keep only columns and rows with text.

    A table without empty columns, empty rows or extra separator lines is returned unchanged."""
    rows = [_cells(line) for line in block]
    separators = sum(1 for row in rows if _is_separator(row))
    data = [row for row in rows if not _is_separator(row)]
    if not data:
        return []
    width = max(len(row) for row in data)
    data = [row + [""] * (width - len(row)) for row in data]
    keep = [col for col in range(width) if any(row[col] for row in data)]
    filled = [row for row in data if any(row[col] for col in keep)]
    if len(keep) == width and len(filled) == len(data) and separators <= 1:
        return block
    if not keep or not filled:
        return []
    clean = [[re.sub(r"\s+", " ", row[col]) for col in keep] for row in filled]
    lines = ["| " + " | ".join(clean[0]) + " |", "|" + "|".join("---" for _ in keep) + "|"]
    lines += ["| " + " | ".join(row) + " |" for row in clean[1:]]
    return lines


def compact_tables(text: str) -> str:
    out: list[str] = []
    block: list[str] = []
    for line in text.split("\n"):
        if TABLE_LINE.match(line):
            block.append(line)
            continue
        if block:
            out.extend(_compact_table(block))
            block = []
        out.append(line)
    if block:
        out.extend(_compact_table(block))
    return "\n".join(out)


def _plausible(day: str) -> str:
    """htmldate dates as YYYY-MM-DD, or "" when implausible (before 1995, in the future)."""
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", day or ""):
        return ""
    return day if "1995-01-01" <= day <= time.strftime("%Y-%m-%d", time.gmtime(time.time() + 86400)) else ""


def page_dates(html: str, url: str) -> str:
    """'Published: … · Updated: …' from the page's own date markers.

    Metadata (meta tags, JSON-LD, <time>) first; the extensive text search is only a fallback and
    its January-1st results are dropped, since they usually come from a bare year (copyright)."""
    from htmldate import find_date

    def find(original: bool) -> str:
        for extensive in (False, True):
            try:
                day = find_date(html, url=url, original_date=original, extensive_search=extensive,
                                outputformat="%Y-%m-%d") or ""
            except Exception:
                day = ""
            day = _plausible(day)
            if day and extensive and day.endswith("-01-01"):
                day = ""
            if day:
                return day
        return ""

    published, updated = find(True), find(False)
    if published and updated and published != updated:
        return f"Published: {published} · Updated: {updated}"
    if published:
        return f"Published: {published}"
    return f"Updated: {updated}" if updated else ""


def html_markdown(html: str, url: str) -> tuple[str, str, str]:
    """Main content as Markdown, without menus, ads or comments. Returns (title, date, text)."""
    text = trafilatura.extract(
        html,
        url=url,
        output_format="markdown",
        include_tables=True,
        include_links=False,
        include_images=False,
        include_comments=False,
        favor_recall=True,
        deduplicate=True,
    ) or ""
    meta = trafilatura.extract_metadata(html, default_url=url)
    title = (meta.title if meta and meta.title else "") or ""
    date = page_dates(html, url)
    text = re.sub(r"\n{3,}", "\n\n", compact_tables(NOISE.sub("", text)))
    return title, date, text.strip()


def challenge(html: str) -> bool:
    return bool(CHALLENGE.search(html[:20000]))


async def read_page(url: str) -> Page:
    via = "direct"
    try:
        final, kind, body = await download(url)
        if kind == "application/pdf" or body[:5] == b"%PDF-":
            title, text = await asyncio.to_thread(pdf_text, body)
            return Page(final, title, "", text, "pdf")
        if kind.startswith("text/") and "html" not in kind or kind in ("application/json", "text/markdown"):
            return Page(final, "", "", body.decode("utf-8", "replace"), via)
        html = body.decode("utf-8", "replace")
        if challenge(html):
            raise Blocked("challenge page")
    except Blocked:
        final, html = await solve(url)
        via = "flaresolverr"
    title, date, text = await asyncio.to_thread(html_markdown, html, final)
    if len(text) < MIN_TEXT_CHARS and PLAYWRIGHT_WS:
        try:
            final, rendered = await render(final)
            r_title, r_date, r_text = await asyncio.to_thread(html_markdown, rendered, final)
            if len(r_text) > len(text):
                title, date, text, via = r_title or title, r_date or date, r_text, "playwright"
        except Exception:
            pass
    if not text:
        text = trafilatura.html2txt(html) or ""
    return Page(final, title, date, text, via)


@mcp.tool(
    annotations=ToolAnnotations(title="Read web page", readOnlyHint=True, openWorldHint=True),
)
async def web_fetch(url: str, max_chars: int = 10000, start: int = 0) -> str:
    """Read a web page or PDF as clean Markdown (main text, headings, lists, tables).

    Long pages come in slices of max_chars characters (1000-20000); the header says when text
    remains and the start value to pass for the next slice. Read only what you need, then cite
    the URL. Private and local network addresses are refused.
    """
    max_chars = max(1000, min(int(max_chars), 20000))
    start = max(0, int(start))
    try:
        target = await check_url(url)
    except Refused as error:
        return f"Refused: {error}"
    page = page_cache.get(target)
    if page is None:
        try:
            page = await read_page(target)
        except Refused as error:
            return f"Refused: {error}"
        except Exception as error:
            return f"Could not read {target} ({type(error).__name__}): {clip(str(error), 300)}"
        page_cache.put(target, page)
    total = len(page.text)
    end = min(total, start + max_chars)
    header = ([f"Title: {page.title}"] if page.title else []) + [f"URL: {page.url}"]
    if page.date:
        header.append(page.date)
    if total == 0:
        header.append("No readable text found on this page.")
        return "\n".join(header)
    if start >= total:
        header.append(f"start={start} is past the end ({total} characters).")
        return "\n".join(header)
    span = f"Characters {start}-{end} of {total}"
    if end < total:
        span += f". More text: web_fetch(url, start={end})"
    header.append(span)
    if page.via != "direct":
        header.append(f"Read via {page.via}.")
    return "\n".join(header) + "\n---\n" + page.text[start:end]


if __name__ == "__main__":
    mcp.run(transport="streamable-http")

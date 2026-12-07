"""FORK(web-tools): tests against real local HTTP servers (no network, no mocks of httpx)."""

import asyncio
import importlib
import json
import os
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest

ARTICLE = (
    "<html><head><title>Test article</title><meta name='date' content='2026-12-01'></head><body>"
    "<nav><a href='/'>Home</a> <a href='/about'>About</a></nav>"
    "<article><h1>Test article</h1><h2>Intro</h2><p>[edit]</p><p>Lead<sup>[1]</sup> sentence.</p>"
    + "".join(f"<p>Paragraph {i}: llama.cpp gained a faster sampler and a new server flag.</p>" for i in range(400))
    + "<table><tr><th>Version</th><th>Date</th></tr><tr><td>b9000</td><td>2026-12-01</td></tr></table>"
    "</article><footer>Cookie banner and ads</footer></body></html>"
)
CHALLENGE = "<html><head><title>Just a moment...</title></head><body>cf-chl-bypass</body></html>"
BODY = "".join(f"<p>Paragraph {i}: the release adds a faster sampler and a new server flag.</p>" for i in range(20))
DATED = (
    "<html><head><title>Dated</title>"
    "<meta property='article:published_time' content='2026-12-01T08:00:00Z'>"
    "<meta property='article:modified_time' content='2026-12-04T09:30:00Z'>"
    f"</head><body><article><h1>Dated</h1>{BODY}</article></body></html>"
)
COPYRIGHT = (
    "<html><head><title>Undated</title></head><body>"
    f"<article><h1>Undated</h1>{BODY}</article><footer>Copyright 2000 Example Corp</footer></body></html>"
)


def pdf_bytes() -> bytes:
    from fpdf import FPDF

    pdf = FPDF()
    pdf.add_page()
    pdf.set_font("Helvetica", size=12)
    pdf.multi_cell(0, 8, "Quarterly report. Revenue grew in the third quarter.")
    return bytes(pdf.output())


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def send(self, status: int, kind: str, body: bytes, extra: dict | None = None):
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        for key, value in (extra or {}).items():
            self.send_header(key, value)
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path.startswith("/search"):
            results = [
                {"url": "https://github.com/ggml-org/llama.cpp/releases", "title": "Releases",
                 "content": "x" * 900, "engines": ["brave", "google", "bing", "ddg"],
                 "publishedDate": "2026-12-05T10:00:00"},
                {"url": "https://www.github.com/ggml-org/llama.cpp/releases/?utm_source=a",
                 "title": "Duplicate", "content": "dup", "engines": ["bing"]},
                {"url": "http:///go/v1/AXuonD-xheA8", "title": "Hostless", "content": "broken", "engines": ["brave"]},
            ] + [{"url": f"https://example.org/{i}", "title": f"Result {i}", "content": "snippet " * 60,
                  "engines": ["brave"]} for i in range(30)]
            body = json.dumps({"results": results, "answers": []}).encode()
            return self.send(200, "application/json", body)
        if self.path == "/article":
            return self.send(200, "text/html; charset=utf-8", ARTICLE.encode())
        if self.path == "/moved":
            return self.send(302, "text/html", b"", {"Location": "/article"})
        if self.path == "/dated":
            return self.send(200, "text/html; charset=utf-8", DATED.encode())
        if self.path == "/copyright":
            return self.send(200, "text/html; charset=utf-8", COPYRIGHT.encode())
        if self.path == "/report.pdf":
            return self.send(200, "application/pdf", pdf_bytes())
        if self.path == "/protected":
            return self.send(503, "text/html", CHALLENGE.encode())
        return self.send(404, "text/plain", b"missing")

    def do_POST(self):
        # Fake FlareSolverr: renders the protected page as the article.
        length = int(self.headers.get("Content-Length", "0"))
        request = json.loads(self.rfile.read(length))
        body = {"status": "ok", "solution": {"url": request["url"], "response": ARTICLE}}
        return self.send(200, "application/json", json.dumps(body).encode())


@pytest.fixture(scope="module")
def site():
    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_port}"
    os.environ.update(
        SEARXNG_URL=base,
        FLARESOLVERR_URL=f"{base}/v1",
        ALLOW_PRIVATE="127.0.0.1",
        PLAYWRIGHT_WS="",
    )
    sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
    module = importlib.import_module("server")
    importlib.reload(module)
    yield base, module
    server.shutdown()


def run(coroutine):
    return asyncio.run(coroutine)


def test_search_is_compact_ranked_and_deduplicated(site):
    base, server = site
    text = run(server.web_search("llama.cpp news", max_results=8, time_range="week"))
    lines = text.splitlines()
    assert lines[0] == 'Search: "llama.cpp news" (page 1)'
    assert "1. Releases" in text and "Duplicate" not in text and "Hostless" not in text
    assert "2026-12-05 · brave, google, bing" in text
    assert "8. Result" in text and "9. Result" not in text
    assert len(text) < 4000  # well under ~2,000 tokens
    assert "web_fetch" in lines[-1]


def test_fetch_returns_markdown_slices_with_next_offset(site):
    base, server = site
    first = run(server.web_fetch(f"{base}/moved", max_chars=2000))
    assert "Title: Test article" in first
    assert f"URL: {base}/article" in first
    assert "Paragraph 0" in first and "Home" not in first.split("---", 1)[1][:200]
    assert "More text: web_fetch(url, start=2000)" in first
    assert "Lead sentence." in first and "<sup>" not in first and "[edit]" not in first
    body = first.split("---\n", 1)[1]
    assert len(body) == 2000
    second = run(server.web_fetch(f"{base}/article", max_chars=2000, start=2000))
    assert "Characters 2000-4000" in second
    tail = run(server.web_fetch(f"{base}/article", max_chars=20000, start=20000))
    assert "More text" not in tail.split("---", 1)[0]
    assert "| Version | Date |" in tail and "| b9000 | 2026-12-01 |" in tail


def test_fetch_reports_missing_pages_without_the_solver(site):
    base, server = site
    text = run(server.web_fetch(f"{base}/gone"))
    assert text == f"Could not read {base}/gone (ValueError): HTTP 404 Not Found"


def test_fetch_reads_pdf(site):
    base, server = site
    text = run(server.web_fetch(f"{base}/report.pdf"))
    assert "## Page 1" in text and "Revenue grew" in text
    assert "Title:" not in text and "Read via pdf." in text


def test_fetch_falls_back_to_flaresolverr_on_challenge(site):
    base, server = site
    text = run(server.web_fetch(f"{base}/protected"))
    assert "Read via flaresolverr." in text and "Paragraph 1" in text


def test_private_and_local_addresses_are_refused_by_default(site):
    base, server = site
    server.ALLOW.clear()
    try:
        for url in ("http://192.168.42.77:8079/", "http://127.0.0.1:1/", "http://169.254.169.254/",
                    "http://10.0.0.1/", "http://172.16.0.1/", "file:///etc/passwd", "http://[::1]/"):
            assert run(server.web_fetch(url)).startswith("Refused:"), url
    finally:
        server.ALLOW.append("127.0.0.1")


def test_sparse_tables_keep_only_columns_and_rows_with_text(site):
    """FORK(web-tools): wiki climate tables come out with dozens of empty columns."""
    base, server = site
    empty = " |  " * 40
    text = "\n".join([
        "Intro.",
        "| Station CASSIS |" + empty + "|",
        "|" + "---|" * 42,
        "| Mois | jan. | fév. | année |" + empty + "|",
        "|" + "---|" * 42,
        "| Températures (°C) |" + empty + "|",
        "| Record  de chaleur | 19,9 | 22,2 | 39,9 |" + empty + "|",
        "|" + "  |" * 42,
        "Outro.",
        "| Version | Date |",
        "|---|---|",
        "| b9000 | 2026-12-01 |",
    ])
    out = server.compact_tables(text)
    assert out.splitlines() == [
        "Intro.",
        "| Station CASSIS |  |  |  |",
        "|---|---|---|---|",
        "| Mois | jan. | fév. | année |",
        "| Températures (°C) |  |  |  |",
        "| Record de chaleur | 19,9 | 22,2 | 39,9 |",
        "Outro.",
        "| Version | Date |",
        "|---|---|",
        "| b9000 | 2026-12-01 |",
    ]
    assert len(out) < len(text) / 3


def test_dates_separate_publication_and_update_and_skip_bare_years(site):
    """FORK(web-tools): metadata dates only; a copyright year is not a publication date."""
    base, server = site
    dated = run(server.web_fetch(f"{base}/dated"))
    assert "Published: 2026-12-01 · Updated: 2026-12-04" in dated.split("---", 1)[0]
    undated = run(server.web_fetch(f"{base}/copyright"))
    header = undated.split("---", 1)[0]
    assert "Published" not in header and "Updated" not in header and "Date:" not in header
    article = run(server.web_fetch(f"{base}/article", max_chars=1000))
    assert "Published: 2026-12-01" in article.split("---", 1)[0]

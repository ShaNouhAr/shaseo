# FORK(web-tools): free web_search / web_fetch MCP server for local models (no LLM, no API key).
FROM python:3.13-slim
COPY requirements.txt /tmp/requirements.txt
# playwright here is only the client library (no browsers): it drives the separate Playwright server.
RUN pip install --no-cache-dir -r /tmp/requirements.txt
RUN useradd -r -u 10001 mcp
WORKDIR /app
COPY server.py .
USER mcp
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD python -c "import socket; socket.create_connection(('127.0.0.1', 8000), 3)"
CMD ["python", "-u", "server.py"]

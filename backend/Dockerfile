FROM python:3.12-slim

WORKDIR /app

# System dependencies for PyMuPDF
RUN sed -i 's|http://deb.debian.org|https://deb.debian.org|g' /etc/apt/sources.list.d/debian.sources \
    && apt-get -o Acquire::Retries=5 -o Acquire::ForceIPv4=true update \
    && apt-get install -y --no-install-recommends \
    libmupdf-dev \
    gcc \
    curl \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
RUN python3 -c "from sentence_transformers import CrossEncoder; CrossEncoder('cross-encoder/ms-marco-MiniLM-L-6-v2'); print('DeBERTa reranker downloaded and cached')"

# Copy application code
COPY . .

# Prompts are version-controlled inside the image
COPY prompts/ /app/prompts/

EXPOSE 8000

# Single worker — async FastAPI handles concurrency via asyncio
# Scale workers only when CPU-bound work appears (not at MVP)
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1", "--reload"]

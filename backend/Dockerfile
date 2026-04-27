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
RUN pip install --no-cache-dir torch --index-url https://download.pytorch.org/whl/cpu
RUN pip install --no-cache-dir -r requirements.txt
RUN python3 -c "from sentence_transformers import CrossEncoder, SentenceTransformer; CrossEncoder('cross-encoder/ms-marco-MiniLM-L-6-v2'); SentenceTransformer('all-MiniLM-L6-v2'); print('Models cached successfully')"

# Copy application code
COPY . .

# Prompts are version-controlled inside the image
COPY prompts/ /app/prompts/

ENV PORT=8000
EXPOSE $PORT

# Single worker — async FastAPI handles concurrency via asyncio
# Use shell syntax to evaluate the $PORT environment variable dynamically.
CMD sh -c "uvicorn main:app --host 0.0.0.0 --port $PORT --workers 1 --timeout-keep-alive 30"

FROM python:3.15-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends git \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY backend/scan_history.py /app/scan_history.py

ENTRYPOINT ["python", "/app/scan_history.py"]
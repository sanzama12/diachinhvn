FROM python:3.12-slim

WORKDIR /app

COPY gis-engine /app/gis-engine
COPY backend /app/backend

RUN pip install --no-cache-dir -r /app/gis-engine/requirements.txt -r /app/backend/requirements.txt

ENV PYTHONPATH=/app/gis-engine:/app/backend
EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--app-dir", "/app/backend", "--host", "0.0.0.0", "--port", "8000"]

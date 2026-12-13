# WeatherCast AI — Weather Data Analysis & Forecasting System

BTech CSE PBL project. Stack: React + Vite + Tailwind, FastAPI, PostgreSQL, scikit-learn, Open-Meteo.

> Status: Step A (scaffold). Features are added stage by stage; this README grows with them.

## Prerequisites (Windows 11)
- Python 3.11 or 3.12, Node.js 20 LTS, Git, VS Code
- Docker Desktop (only for PostgreSQL; optional, SQLite fallback exists)

## Run the backend
Open the `weathercast-ai` folder in VS Code, then in a terminal:

```powershell
docker compose up -d
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
uvicorn app.main:app --reload --port 8000
```

Check: http://localhost:8000/api/health and http://localhost:8000/docs

## Run tests (from the project root, venv active)
```powershell
pytest tests -v
```

## Troubleshooting
- **"running scripts is disabled"** on activate: run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, reopen the terminal.
- **Port 5432 busy**: another PostgreSQL is running; stop it or change the left port in `docker-compose.yml` and in `DATABASE_URL`.
- **`database: "unavailable"`** in health: Docker isn't running, or use the SQLite line in `.env`.
- **`ModuleNotFoundError: app`**: run uvicorn from inside `backend/`.

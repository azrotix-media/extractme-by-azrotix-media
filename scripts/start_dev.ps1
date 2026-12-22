# Start ExtractMe Backend & Frontend in Development Mode
Write-Host "Starting ExtractMe Backend (http://127.0.0.1:8000)..." -ForegroundColor Green
Start-Process -NoNewWindow -FilePath "backend\.venv\Scripts\python.exe" -ArgumentList "-m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload" -WorkingDirectory "backend"

Write-Host "Starting ExtractMe Frontend (http://localhost:5173)..." -ForegroundColor Green
Set-Location frontend
npm run dev

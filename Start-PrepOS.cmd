@echo off
setlocal
pushd "%~dp0" || exit /b 1
if not exist "index.html" goto incomplete
if not exist "server.py" goto incomplete
if not exist "src\domain.js" goto incomplete
echo Starting PrepOS on this Windows computer. Keep this window open.
where py >nul 2>&1
if not errorlevel 1 (
  py -3 -c "import sys,sqlite3; assert sys.version_info >= (3,10); sqlite3.connect(':memory:').execute('SELECT json_valid(1)')" >nul 2>&1
  if not errorlevel 1 (
    py -3 server.py --open
    goto done
  )
)
where python >nul 2>&1
if not errorlevel 1 (
  python -c "import sys,sqlite3; assert sys.version_info >= (3,10); sqlite3.connect(':memory:').execute('SELECT json_valid(1)')" >nul 2>&1
  if not errorlevel 1 (
    python server.py --open
    goto done
  )
)
echo No compatible Python 3.10+ detected. Opening the local-only practice page.
start "" "%CD%\index.html"
goto finish
:incomplete
echo Extract the entire PrepOS folder before starting this file.
pause
goto finish
:done
if errorlevel 1 (
  echo PrepOS could not start. If already running, visit http://127.0.0.1:8791/ in Edge.
  pause
)
:finish
popd
endlocal

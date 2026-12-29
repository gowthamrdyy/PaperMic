@echo off
setlocal
cd /d "%~dp0"
set PYTHONUTF8=1
set "VENV=%LOCALAPPDATA%\Padutha Theyaga\runtime-105"
set "PY=%VENV%\Scripts\python.exe"
if exist "%VENV%\ready" goto start
py -3.12 -c "import struct; assert struct.calcsize('P')==8" || goto missing
py -3.12 -m venv "%VENV%" || goto fail
"%PY%" -m pip install --upgrade pip || goto fail
"%PY%" -m pip install torch==2.8.0 torchaudio==2.8.0 --index-url https://download.pytorch.org/whl/cpu || goto fail
"%PY%" -m pip install -r requirements-windows.txt || goto fail
"%PY%" -c "import omnivoice,torchaudio,imageio_ffmpeg,fastapi,uvicorn" || goto fail
echo OK>"%VENV%\ready"
:start
echo Leave this window open while using Padutha Theyaga. Press Ctrl+C to quit.
"%PY%" Windows.py
if errorlevel 1 goto fail
exit /b 0
:missing
echo Install Python 3.12 x64 with the Python Launcher from python.org and retry.
:fail
pause
exit /b 1

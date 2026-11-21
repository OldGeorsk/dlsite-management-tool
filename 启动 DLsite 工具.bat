@echo off
setlocal
cd /d "%~dp0"
title DLsite Tool

if exist ".venv\Scripts\pythonw.exe" if exist ".venv\Lib\site-packages\openpyxl\__init__.py" (
  start "" /b "%~dp0.venv\Scripts\pythonw.exe" "%~dp0launcher.py" --web-ui
  exit /b
)

where powershell.exe >nul 2>&1
if errorlevel 1 (
  echo PowerShell was not found. This launcher requires Windows PowerShell.
  echo Please run: python launcher.py
  echo.
  pause
  exit /b 1
)

powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-dlsite-tool.ps1" -WebUI
set "EXIT_CODE=%ERRORLEVEL%"

if not "%EXIT_CODE%"=="0" (
  echo.
  echo Launcher failed with exit code %EXIT_CODE%.
  pause
)
exit /b %EXIT_CODE%

@echo off
setlocal
cd /d "%~dp0"
node desktop\launcher.mjs
if errorlevel 1 pause

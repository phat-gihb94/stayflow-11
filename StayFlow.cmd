@echo off
chcp 65001 >nul
title StayFlow
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\stayflow.ps1" %*
set ma=%errorlevel%
if not "%ma%"=="0" pause
exit /b %ma%

@echo off
rem N21 - bam dup de cai Telegram Bot: dan token BotFather, script ghi vao NodeRED_N21\bi_mat.json
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0cai_telegram.ps1" %*
pause

@echo off
rem Brings this folder up to date with GitHub. Your own unsent edits are kept.
setlocal
cd /d "%~dp0"
if not exist ".git" (echo Run link-to-github.bat first.& pause & exit /b 1)
git pull --rebase --autostash origin main || (echo Some of your edits clash with changes on GitHub. Fix the files git lists, then run this again.& pause & exit /b 1)
echo Up to date.
pause

@echo off
rem One-time: turns this folder into a copy linked to github.com/botzy2005/liftly.
rem Nothing in this folder is overwritten or deleted; files missing here are added from GitHub.
setlocal
cd /d "%~dp0"
where git >nul 2>nul || (echo Git is not installed. Install it from https://git-scm.com/download/win and run this again.& pause & exit /b 1)
if exist ".git" (echo This folder is already linked to GitHub:& git remote -v & pause & exit /b 0)
git init -b main >nul || (echo Could not set up git here.& pause & exit /b 1)
git remote add origin https://github.com/botzy2005/liftly.git
echo Getting the latest version from GitHub...
git fetch origin main || (echo Could not reach GitHub. Check your connection and try again.& rmdir /s /q .git & pause & exit /b 1)
git reset origin/main >nul
for /f "delims=" %%f in ('git ls-files --deleted') do git checkout -- "%%f"
git branch --set-upstream-to=origin/main main >nul
echo.
echo Linked to GitHub. Files here that differ from GitHub (empty means none):
git status --short
echo.
echo From now on: push-to-github.bat sends your changes, get-from-github.bat brings in new ones.
pause

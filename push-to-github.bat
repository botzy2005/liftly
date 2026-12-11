@echo off
rem Sends the changes in this folder to GitHub. GitHub then republishes the website (and Supabase, if supabase\ changed).
setlocal
cd /d "%~dp0"
if not exist ".git" (echo Run link-to-github.bat first.& pause & exit /b 1)
git add -A
git diff --cached --quiet && (echo Nothing to send.& pause & exit /b 0)
git status --short
set "MSG="
set /p "MSG=Describe the change (Enter for 'Update Liftly'): "
if "%MSG%"=="" set "MSG=Update Liftly"
git commit -m "%MSG%" || (pause & exit /b 1)
git pull --rebase --autostash origin main || (echo Your change and one on GitHub touch the same lines. Fix the files git lists, then run this again.& pause & exit /b 1)
git push origin main || (echo Push failed. If a GitHub sign-in window opened, finish it and run this again.& pause & exit /b 1)
echo.
echo Sent. The site updates in about a minute: https://botzy2005.github.io/liftly/
pause

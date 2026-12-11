@echo off
rem Publishes Liftly to Netlify. The first time, it asks you to log in to Netlify and to create or pick a site.
cd /d "%~dp0"
echo.
echo  Publishing Liftly to Netlify...
echo  (First time: a browser window opens to log in, then choose "Create & configure a new project".)
echo.
call npx --yes netlify-cli@latest deploy --build --prod
echo.
pause

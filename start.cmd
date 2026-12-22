@echo off
setlocal
cd /d "%~dp0"
set "PATH=%CD%\.tools\node-v24.14.0-win-x64;%CD%\.tools;%PATH%"
if not exist node_modules\.bin\tsx.cmd (
  call pnpm.cmd install --frozen-lockfile || exit /b 1
)
call pnpm.cmd build || exit /b 1
node --import tsx apps/start.ts local init || exit /b 1
echo http://localhost:8080
echo user@pizza.test / admin@pizza.test
echo Demo password
type .local\password
echo.
node --import tsx apps/start.ts local

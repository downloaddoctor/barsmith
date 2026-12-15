@echo off
setlocal
cd /d "%~dp0"
rem Barsmith one-click launcher. When barsmith-proxy.cjs is already next to this file and Node 20+ runs it, it is started at once.
rem Otherwise it finds Node 20+ (installs a private copy in .\node-runtime when missing), downloads barsmith-proxy.cjs from the site, then runs it.
set "BARSMITH_SITE=__SITE__"
set "PATH=%~dp0node-runtime;%PATH%"
set "A=x64"
if /i "%PROCESSOR_ARCHITECTURE%"=="ARM64" set "A=arm64"
rem a leftover file that is not the proxy script (such as an HTML page) is removed and downloaded again
if exist "%~dp0barsmith-proxy.cjs" (
  findstr /c:"Barsmith offline server" "%~dp0barsmith-proxy.cjs" >nul 2>&1
  if errorlevel 1 del "%~dp0barsmith-proxy.cjs"
)
rem with the proxy present and a usable Node, nothing below installs or downloads: it runs right away
node -e "process.exit(+process.versions.node.split('.')[0]>=20?0:1)" >nul 2>&1
if errorlevel 1 (
  echo Node.js 20 or newer was not found. Downloading a private copy, no admin rights needed...
  powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; $v=(Invoke-RestMethod 'https://nodejs.org/dist/index.json' | Where-Object { $_.version -like 'v22.*' } | Select-Object -First 1).version; $z=Join-Path $env:TEMP 'barsmith-node.zip'; Invoke-WebRequest ('https://nodejs.org/dist/'+$v+'/node-'+$v+'-win-%A%.zip') -OutFile $z; $t=Join-Path $env:TEMP 'barsmith-node-x'; Remove-Item $t -Recurse -Force -ErrorAction SilentlyContinue; Remove-Item 'node-runtime' -Recurse -Force -ErrorAction SilentlyContinue; Expand-Archive $z $t; Move-Item (Get-ChildItem $t | Select-Object -First 1).FullName 'node-runtime'"
)
node -e "process.exit(+process.versions.node.split('.')[0]>=20?0:1)" >nul 2>&1
if errorlevel 1 (
  echo Could not install Node.js. Install Node 20+ from https://nodejs.org and run this file again.
  pause
  exit /b 1
)
if not exist "%~dp0barsmith-proxy.cjs" echo Downloading the proxy from %BARSMITH_SITE% ...
if not exist "%~dp0barsmith-proxy.cjs" node -e "fetch(process.env.BARSMITH_SITE+'barsmith-proxy.cjs').then(r=>{if(!r.ok)throw new Error('HTTP '+r.status);return r.text()}).then(t=>{if(t.trimStart().startsWith('<')||!t.includes('Barsmith offline server'))throw new Error('the site did not serve the proxy file');require('fs').writeFileSync('barsmith-proxy.cjs',t)}).catch(e=>{console.error(e.message);process.exit(1)})"
if not exist "%~dp0barsmith-proxy.cjs" (
  echo Could not download barsmith-proxy.cjs. Check your internet connection and run this file again.
  pause
  exit /b 1
)
rem the proxy opens the browser itself (port 24730, or 24731 when taken)
if not exist "%~dp0sync-hub.cjs" node -e "fetch(process.env.BARSMITH_SITE+'sync-hub.cjs').then(r=>r.ok?r.text():Promise.reject()).then(t=>{if(t.trimStart().startsWith('<'))throw 0;require('fs').writeFileSync('sync-hub.cjs',t)}).catch(()=>{})"
node "%~dp0barsmith-proxy.cjs" %*
echo.
echo The proxy stopped.
pause

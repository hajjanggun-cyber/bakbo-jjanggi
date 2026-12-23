@echo off
setlocal
pushd "%~dp0" || exit /b 1
set "out=Bakbo_Longform_v1.zip"
if exist "%out%" goto verify
if not exist "%out%.001" goto error
if not exist "%out%.002" goto error
copy /b "%out%.001"+"%out%.002" "%out%" >nul || goto error
:verify
powershell.exe -NoProfile -Command "if ((Get-FileHash -LiteralPath $env:out -Algorithm SHA256).Hash -ne '0edbd2a9e012d24d961b7928173040bf0ab72f56b37e0dc3c9ca0b5447ee0ba9') { exit 1 }" || goto error
echo Verified: %out%
goto end
:error
echo Check both parts and the destination ZIP. No existing ZIP was replaced.
:end
popd
pause

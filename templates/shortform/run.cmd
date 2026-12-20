@echo off
setlocal
cd /d "%~dp0"
if "%~1"=="" (
 echo Drag an OBS recording onto run.cmd.
 pause
 exit /b 1
)
set "cfg=002.json"
set /p "cfg=Settings file [002.json]: "
python render.py "%~f1" "%cfg%" "%~dpn1_short.mp4"
pause

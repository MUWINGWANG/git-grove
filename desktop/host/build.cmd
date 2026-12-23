@echo off
setlocal
call "%GROVE_VC%" >nul
if errorlevel 1 exit /b 1
cl /nologo /O2 /W4 /MT /EHsc /utf-8 /std:c++17 win.cpp /Fo..\.cache\grove-host.obj /Fe..\.cache\bundle\host\grove-host.exe /link user32.lib dwmapi.lib
exit /b %errorlevel%

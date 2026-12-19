@echo off
REM DevCore installer - Windows (CMD)
REM Python varsa install.py, yoksa PowerShell fallback (Python gerekmez).

setlocal

set "BUNDLE_DIR=%~dp0"
echo DevCore installation starting - target: %CD%
echo Source package: %BUNDLE_DIR%

REM Prefer the `py` launcher: a bare `python` on Windows can be the Microsoft
REM Store alias stub, which exists but cannot actually run scripts.
where py >nul 2>nul
if %errorlevel%==0 (
    py "%BUNDLE_DIR%install.py" %*
    exit /b %errorlevel%
)

where python >nul 2>nul
if %errorlevel%==0 (
    python "%BUNDLE_DIR%install.py" %*
    exit /b %errorlevel%
)

echo Python not found - falling back to PowerShell installer.
where powershell >nul 2>nul
if %errorlevel%==0 (
    powershell -ExecutionPolicy Bypass -File "%BUNDLE_DIR%install.ps1" %*
    exit /b %errorlevel%
)

echo ERROR: no Python, no py launcher, no PowerShell found. Cannot install.
exit /b 1
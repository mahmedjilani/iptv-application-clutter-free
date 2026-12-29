"""First-run setup for the packaged .exe: copies the app and adds shortcuts. No admin rights needed."""
import ctypes
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

NAME = "IPTV Application - Clutter Free"
HOME = Path(os.environ.get("IPTV_INSTALL_DIR") or Path(os.environ["LOCALAPPDATA"]) / "Programs" / "IPTVPlayer")
TARGET = HOME / "IPTVPlayer.exe"
SHORTCUTS = r"""
$folders = if ($env:IPTV_LINKS) { @($env:IPTV_LINKS) } else { [Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Programs') }
foreach ($folder in $folders) {
  $path = Join-Path $folder ($env:IPTV_NAME + '.lnk')
  if ($env:IPTV_REMOVE) { if (Test-Path $path) { Remove-Item $path }; continue }
  $link = (New-Object -ComObject WScript.Shell).CreateShortcut($path)
  $link.TargetPath = $env:IPTV_TARGET
  $link.WorkingDirectory = Split-Path $env:IPTV_TARGET
  $link.Save()
}
"""


def ask(text, buttons):
    return ctypes.windll.user32.MessageBoxW(None, text, NAME, buttons | 0x40000)


def shortcuts(remove=False):
    env = {**os.environ, "IPTV_NAME": NAME, "IPTV_TARGET": str(TARGET)}
    if remove:
        env["IPTV_REMOVE"] = "1"
    subprocess.run(["powershell", "-NoProfile", "-NonInteractive", "-Command", SHORTCUTS], env=env, check=True,
                   creationflags=subprocess.CREATE_NO_WINDOW, stdin=subprocess.DEVNULL)


def install(ports, quit_running):
    for port in ports:
        quit_running(port)
    HOME.mkdir(parents=True, exist_ok=True)
    for attempt in range(20):  # the old copy may need a moment to close
        try:
            shutil.copyfile(sys.executable, TARGET)
            break
        except PermissionError:
            if attempt == 19:
                raise
            time.sleep(0.5)
    shortcuts()


def handled(argv, ports, quit_running):
    """Returns True when setup did the work and this copy should close."""
    if "--uninstall" in argv:
        for port in ports:
            quit_running(port)
        shortcuts(remove=True)
        ask(f"The shortcuts were removed. To finish, delete this folder:\n{HOME}", 0x40)
        return True
    here = Path(sys.executable).resolve()
    if here == TARGET.resolve() or "--portable" in argv or "--no-window" in argv:
        return False
    if "--install" not in argv:
        choice = ask("Install IPTV Application - Clutter Free on this computer?\n\n"
                     "Yes: adds it to the desktop and Start menu, or updates it.\n"
                     "No: just runs it this time.", 0x23)
        if choice != 6:
            return choice == 2  # Cancel closes, No runs without installing
    try:
        install(ports, quit_running)
    except (OSError, subprocess.SubprocessError) as error:
        ask(f"The app could not be installed.\n\n{error}", 0x10)
        return True
    # A fresh environment, so the new copy unpacks its own files.
    env = {**os.environ, "PYINSTALLER_RESET_ENVIRONMENT": "1"}
    subprocess.Popen([str(TARGET)] + (["--no-window"] if "--quiet" in argv else []), env=env, cwd=str(HOME))
    return True

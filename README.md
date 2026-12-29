# IPTV Application - Clutter Free

A clean, fast Windows player for IPTV accounts that use Xtream Codes logins.

![Movies home screen, with sample artwork](docs/movies.png)

**New here? Read the [step-by-step guide](docs/GUIDE.md)** for installing the app, signing in and using every feature.

## Install

1. Download **IPTVPlayer.exe** from the [latest release](https://github.com/mahmedjilani/iptv-application-clutter-free/releases/latest).
2. Open it and choose **Yes** to install. It adds a desktop and Start menu shortcut. You do not need admin rights or Python.
3. Enter the server address, username and password from your provider, or paste their full link into the first box.

Windows may say "Windows protected your PC", because the app is not signed with a paid certificate. If you downloaded it from this repository, choose **More info**, then **Run anyway**. Each release lists a SHA-256 checksum if you want to check the file first.

**Update:** download the new version, open it and choose **Yes**. Your account and lists are kept.

**Uninstall:** delete the two shortcuts and the folder `%LOCALAPPDATA%\Programs\IPTVPlayer`. To erase your account and lists too, delete `%LOCALAPPDATA%\IPTVPlayer`.

Needs Windows 10 or 11 with Microsoft Edge or Google Chrome. [VLC](https://www.videolan.org/) is optional, for the few formats the app cannot play.

## Features

- Live TV with a programme guide, movies and series, with resume and next episode
- Anti-freeze: a reserve of video, and automatic reconnection when the provider drops
- Multiview: up to six live channels at once. Click one to hear it, double-click for full screen
- Your own channel lists, with bulk add, move, remove and reorder
- Add your own live stream links (`.m3u8` or `.ts`)

![Adding a channel to a list](docs/lists.png)

## If something does not work

- **A channel will not start:** it may be down at the provider. Try another copy of the same channel.
- **It freezes:** in Settings, raise the anti-freeze buffer.
- **Channels cut out in Multiview:** your provider may limit how many you can watch at once. In Settings, lower "Provider channels in Multiview".

## Privacy

Your login stays on your computer, with the password encrypted for your Windows user. The app connects to your provider, to any stream links you add, and to the sites that host channel logos and posters. It has no tracking. Many providers use plain `http://`, which is not encrypted in transit.

## Content

This is only a player. It comes with no channels, accounts or streams. Use it with services and streams you have the right to watch.

## For developers

The backend is `server.py` (Python standard library only) and the interface is in `web/` (no build step).

```powershell
python server.py                      # run from source
python -m unittest discover tests     # run the tests
./build.ps1                           # build dist\IPTVPlayer.exe
```

Pushing a tag such as `v1.0.0` builds the app and publishes a release. Set the same number in `VERSION` in `server.py`.

Includes [hls.js](https://github.com/video-dev/hls.js) and [mpegts.js](https://github.com/xqq/mpegts.js), both under the Apache License 2.0. See `licenses/`.

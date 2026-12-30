# How to install and use the app

- [Before you start](#before-you-start)
- [Install](#install)
- [Sign in](#sign-in)
- [Watch live TV](#watch-live-tv)
- [Watch movies and series](#watch-movies-and-series)
- [Make your own channel lists](#make-your-own-channel-lists)
- [Add a channel by link](#add-a-channel-by-link)
- [Watch several channels at once](#watch-several-channels-at-once)
- [Settings](#settings)
- [Keyboard shortcuts](#keyboard-shortcuts)
- [Fix a problem](#fix-a-problem)
- [Update or uninstall](#update-or-uninstall)

## Before you start

You need:

- A Windows 10 or 11 computer with Microsoft Edge or Google Chrome.
- An account with an IPTV provider that supports **Xtream Codes**. The provider gives you a server address, a username and a password. The app does not include an account or any channels.
- Optional: [VLC](https://www.videolan.org/), a free player for the few video formats the app cannot play.

The app does not run on phones, TVs or Macs.

## Install

1. Open the [download page](https://github.com/mahmedjilani/iptv-application-clutter-free/releases/latest).
2. Under **Assets**, click **IPTVPlayer.exe**. If your browser warns that the file is not commonly downloaded, choose to keep it.
3. Open the file from your Downloads folder.
4. If Windows says "Windows protected your PC", click **More info**, then **Run anyway**. This appears because the app is not signed with a paid certificate. Only do this if you downloaded the file from the page above.
5. When asked whether to install, choose:
   - **Yes** to install it and add shortcuts to the desktop and Start menu.
   - **No** to run it once without installing.
   - **Cancel** to close it.

From then on, open **IPTV Application - Clutter Free** from your desktop or Start menu.

## Sign in

![The sign-in screen](login.png)

1. In **Server**, enter the address from your provider, including the number at the end if there is one. For example, `http://example.com:8080`.
2. Enter your **Username** and **Password**.
3. If you like, give the account a **Name**, such as "Home".
4. Click **Connect**.

If your provider sent you one long link containing `username=` and `password=`, paste the whole link into **Server** and leave the username and password empty.

Leave **Accept an invalid certificate** off unless your provider tells you to turn it on. It makes the connection less secure.

You only sign in once. The first load can take a little while if your provider has many channels.

## Watch live TV

1. Click **Live TV**, then pick a category on the left.
2. Click a channel to play it.
3. Double-click the picture, or press **F**, for full screen.

To find a channel, type in the search box at the top left. To save one, point at it and click the star. It then appears under **Favourites**.

## Watch movies and series

1. Click **Movies** or **Series**.
2. Browse **Home**, pick a category, or search.
3. Click a title, then **Play**. For a series, pick a season and an episode.

If you stop partway, the title appears under **Continue Watching**, and you can resume or choose **Start Over**.

## Make your own channel lists

![Adding a channel to a list](lists.png)

**Create a list:** in **Live TV**, click **New List** on the left and give it a name, such as "News".

**Add one channel:** point at any channel, click the **three dots** and choose a list. Choosing a ticked list again removes the channel from it.

**Add many channels:** click **Select** above the channels, click each one you want, then click **Add to List**.

**Move, reorder or remove:** open one of your lists and click the **three dots** on a channel.

**Rename or delete a list:** open the list and click the **three dots** at the top. Deleting a list does not delete its channels.

## Add a channel by link

You can add live streams that are not from your provider. Use links you have the right to watch.

1. In **Live TV**, click the **+** button above the channels.
2. Enter a name and the stream link, which usually ends in `.m3u8` or `.ts`. A normal web page address will not work.
3. Click **Add Channel**. It appears under **My Channels**.

To delete one, open it and click **Remove**.

## Watch several channels at once

![Two sample channels playing in Multiview](multiview.png)

Multiview shows up to six live channels together.

1. In **Live TV**, click **Multiview** on the left.
2. Click **Add Channel**, search, and click each channel you want.

You can also click **Select**, choose two to six channels, and click **Watch Together**.

| To do this | Do this |
|---|---|
| Hear a channel | Click it once, or press its number, **1** to **6** |
| Fill the screen with a channel | Double-click it. Double-click again to go back |
| Make one channel bigger | Click **One Large** |
| Remove a channel | Point at it and click the **X** |

Many providers limit how many channels you can watch at once, and your other devices may count too. The app starts with one from your provider. If your account allows more, raise the number in **Settings**. Channels you added by link do not count towards that. Each extra channel also needs more internet speed.

## Settings

Click **Settings** at the bottom left.

- **Accounts:** see when your account expires, add another account, switch between accounts or remove one.
- **Anti-freeze buffer:** how much video is kept in reserve. **Normal** suits most people. **Strong** or **Maximum** copes better with a poor connection, but some channels take up to about 30 seconds longer to start. When a channel allows it, the app plays about 30 seconds behind live, so short pauses do not show.
- **Provider channels in Multiview:** how many of your provider's channels can play together, from 1 to 3.

## Keyboard shortcuts

| Key | What it does |
|---|---|
| Space | Play or pause |
| F | Full screen |
| M | Mute |
| Page Up / Page Down | Previous or next channel |
| Left / Right | Skip 10 seconds in a movie or episode |
| Ctrl + K | Search |
| 1 to 6 | Choose which channel you hear in Multiview |
| Up / Down | Volume in Multiview |

## Fix a problem

**I cannot sign in.** Check the server address, including `http://` and the number at the end. Check that the username and password have no extra spaces, and ask your provider whether the account is active.

**One channel will not play.** It is probably down at the provider. Many providers list the same channel more than once, so try another copy.

**No channels play.** Close other devices using the account, because you may have reached your provider's limit. **Settings** shows how many connections are in use.

**It keeps buffering.** Set **Anti-freeze buffer** to **Strong** or **Maximum**. Use a network cable or move closer to your Wi-Fi router. If only some channels or titles buffer, the provider is probably sending them too slowly, and no setting can fix that. Try another copy of the same channel.

**"Connection limit reached", or every channel stopped working.** Your provider counts the account as in use. Close the app on your other devices, wait a few minutes and try one channel. If it does not clear, ask your provider to reset your connections.

**Channels stop in Multiview.** In **Settings**, lower **Provider channels in Multiview**. If they stutter, remove a channel.

**There is a picture but no sound.** Press **M** in case it is muted. Some movies use a sound format that only VLC can play. Install VLC, restart the app and use **Open in VLC**.

**Still stuck?** Open an issue on the [Issues page](https://github.com/mahmedjilani/iptv-application-clutter-free/issues) and describe what happened. Issues are public, so **never include your server address, username, password or provider link**, and check screenshots for them too.

## Update or uninstall

**Update:** download the latest **IPTVPlayer.exe**, open it and choose **Yes**. Your account and lists are kept.

**Uninstall:**

1. Close the app and wait about five minutes for it to shut down fully.
2. Delete the desktop and Start menu shortcuts.
3. Press **Windows + R**, enter `%LOCALAPPDATA%\Programs` and delete the **IPTVPlayer** folder.
4. To erase your account and lists too, press **Windows + R**, enter `%LOCALAPPDATA%` and delete the **IPTVPlayer** folder there.

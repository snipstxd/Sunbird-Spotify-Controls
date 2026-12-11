# Spotify Controls for Sunbird

A lightweight Spotify plugin for the [Sunbird](https://discord.gg/qbgpUg4ZFj) Discord client, inspired by Vencord's SpotifyControls. It's a single JavaScript file with no dependencies.

## Features

### Player above your user panel
- Album cover, song name, artists and album
- Live progress bar with the current time and song length
- Shuffle, Previous, Play/Pause, Next and Repeat buttons
- Shuffle and Repeat light up when they're on, and Repeat shows a "1" when it's repeating a single song
- Shuffle shows a sparkle when Smart Shuffle is on
- Long names are shortened with "…" so they fit the panel
- Previous restarts the song if it's more than 3 seconds in, like Spotify does
- Works with podcasts too
- Hides itself when nothing is playing

### Slash commands
| Command | What it does |
| --- | --- |
| `/seek <time>` | Jumps to a point in the current song: `1:30`, `90` (seconds), `+10` or `-15` |
| `/song` | Posts the Spotify link of the song you're listening to, from your account |
| `/album` | Posts the Spotify link of the album you're listening to, from your account |

`/song` and `/album` send a normal message, so they work in DMs, group chats and servers.

### Message actions
Right-click any message that contains a Spotify link to get:
- **Play in Spotify**: starts that song, album, playlist or artist in your Spotify app
- **Add to Spotify queue**: puts that song or episode next in your queue

### Settings
| Setting | Default | What it does |
| --- | --- | --- |
| Hide when paused | Off | Only shows the player while something is playing |
| Show album name | On | Shows the album on its own line under the artists |
| Text width (%) | 100 | Where long names get cut off with "…". Raise it if names are cut too early, lower it if they still run off the edge |
| Previous restarts the song | On | Previous goes back to the start if the song is past 3 seconds |

### Automatic updates
This repo is a Sunbird plugin repository. Every push that changes the plugin publishes a new release, and Sunbird offers the update from its plugin catalog.

## How it works
The plugin uses the Spotify account you've linked to Discord to get a Spotify access token, the same way Vencord does, so there's nothing to log in to or set up. It then talks to Spotify's Web API directly.

To stay light, it checks Spotify every 3 seconds while music is playing and every 10 seconds otherwise. Between checks, the progress bar moves forward locally.

## Permissions
| Permission | Why |
| --- | --- |
| Web requests (`http`) | Talks to Spotify's API |
| Discord API reads (`discord-read`) | Gets your Spotify token from your linked Discord connection |
| Discord API writes (`discord-write`) | Lets `/song` and `/album` post the link for you |

## Requirements
- A Spotify account linked to Discord (User Settings → Connections)
- **Spotify Premium** for the buttons, `/seek`, and the message actions. Spotify only allows remote playback control for Premium accounts. Without Premium, the player still shows what's playing.

## Limitations
These come from Sunbird's plugin API, not the plugin itself:
- The player's look (hover effects, spacing) is drawn by Sunbird and can't be styled by plugins
- The progress bar can't be clicked or dragged to seek, so use `/seek` instead
- Clicking a Spotify link opens it in your browser, because plugins can't open the Spotify app directly
- Commands use Sunbird's command icon, and their order in the command list is decided by Discord

<div align="center">

<img src="docs/assets/app-icon.png" alt="Pulse Music Player" width="128" height="128" />

# ⚡ Pulse — Free Lossless Music Player

**Personal, ad-free, high-fidelity music & podcast player for macOS, iOS, Android, and Web.**  
Zero subscriptions. Zero advertisements. Bit-perfect original audio with continuous background lock-screen playback and cloud library sync.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=for-the-badge)](LICENSE)
[![Platform](https://img.shields.io/badge/Platform-macOS%20%7C%20iOS%20%7C%20Android%20%7C%20Web-00c2d1.svg?style=for-the-badge)](https://github.com/dat-nnguyen/real-free-music-player)
[![React 19](https://img.shields.io/badge/React-19.x-61DAFB.svg?style=for-the-badge&logo=react)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-8.x-646CFF.svg?style=for-the-badge&logo=vite)](https://vitejs.dev/)
[![Electron](https://img.shields.io/badge/Electron-44.x-47848F.svg?style=for-the-badge&logo=electron)](https://www.electronjs.org/)
[![Capacitor](https://img.shields.io/badge/Capacitor-7.x-119EFF.svg?style=for-the-badge&logo=capacitor)](https://capacitorjs.com/)
[![Supabase](https://img.shields.io/badge/Supabase-Cloud%20Sync-3ECF8E.svg?style=for-the-badge&logo=supabase)](https://supabase.com/)
[![Tests](https://img.shields.io/badge/Tests-48%2F48%20Passing-brightgreen.svg?style=for-the-badge&logo=vitest)](tests/)

<br />

<img src="docs/assets/desktop-hero.png" alt="Pulse Desktop High-Fidelity Audio Player" width="100%" />

</div>

---

## 📸 Visual Showcase & Demos

Pulse features a tailor-crafted dark glassmorphic design system with neon cyan accents, fluid micro-interactions, and hardware-accelerated audio processing across all devices.

### 📱 Mobile & iPhone Experience (Lock-Screen Playback)

<div align="center">
<table>
  <tr>
    <td align="center" width="50%">
      <b>iPhone Playlists & Dynamic Island View</b><br/><br/>
      <img src="docs/assets/mobile-playlists.png" alt="Pulse iPhone Playlists & Dynamic Island" width="340" />
    </td>
    <td align="center" width="50%">
      <b>Native Mobile Tracklist & Now Playing</b><br/><br/>
      <img src="docs/assets/mobile-tracklist.png" alt="Pulse Mobile Tracklist View" width="340" />
    </td>
  </tr>
</table>
</div>

### 🎛️ Hardware 5-Band Equalizer & Visualizer
Studio-grade parametric equalization powered by the Web Audio API with dedicated Bass Boost and real-time spectrum visualizer canvas.

<div align="center">
<img src="docs/assets/equalizer-modal.png" alt="Pulse 5-Band Hardware Equalizer" width="90%" />
</div>

### 📥 Universal Audio Ingestion & YouTube Search
Built-in search engine, direct URL audio downloader, and Apple Podcasts directory.

<div align="center">
<img src="docs/assets/downloader-view.png" alt="Pulse YouTube Search and Audio Downloader" width="90%" />
</div>

---

## ✨ Key Features

- **💎 Bit-Perfect High-Fidelity Audio Engine**:
  - Preserves master-grade 320kbps MP3, FLAC (24-bit studio lossless), WAV, and AAC/M4A streams.
  - Zero lossy transcoding, artificial dynamic compression, or bitrate degradation.
  - Smooth cross-fade, seamless track chaining, and intelligent audio buffer management.

- **🖥️ Native macOS Desktop Application**:
  - Direct 1-click installation to your Mac's `/Applications` directory (`Pulse.app`).
  - Standalone release `.dmg` installer for easy distribution.
  - Frameless macOS window with native traffic-light buttons and smooth drag zones.
  - High-resolution Retina dock icon and custom menu bar integration.

- **📱 Full iPhone, iPad & Android Support**:
  - **Instant Safari PWA**: Add to Home Screen in seconds for a standalone, fullscreen borderless experience without developer mode.
  - **Native iOS Project**: Full Capacitor Xcode workspace configured with `Audio, AirPlay, and Picture in Picture` background modes.
  - **Continuous Lock-Screen Playback**: Keeps playing when the screen is locked or while using other apps.
  - **MediaSession Control Center Integration**: Dynamic lock-screen album artwork, title/artist display, scrubbing, and headphone remote controls.

- **🎛️ Hardware-Accelerated 5-Band Equalizer**:
  - 5-band parametric filters: **60Hz (Sub-Bass)**, **250Hz (Bass)**, **1kHz (Mids)**, **4kHz (Upper Mids)**, and **16kHz (Treble)**.
  - Independent **Bass Boost** amplifier slider (+0 dB to +12 dB).
  - One-click studio presets: *Flat, Bass Boost, Vocal Boost, Acoustic, Rock, Electronic, Treble Boost*.
  - Live frequency spectrum visualizer analyzing real-time PCM waveforms.

- **📥 Music & Podcast Ingestion Engine**:
  - **Built-in YouTube Search**: Search millions of songs without opening a browser or requiring an external API key.
  - **Direct URL Downloader**: Ingest tracks, albums, or full playlists from YouTube, SoundCloud, and Bandcamp directly into your vault.
  - **Apple Podcasts Directory**: Browse, search, and stream millions of podcast episodes with offline episode caching.
  - **Local Audio Drag & Drop**: Drop `.mp3`, `.flac`, `.wav`, or `.m4a` files straight into Pulse with automatic ID3 metadata and high-res cover art extraction.

- **💾 100% Offline Vault**:
  - Downloaded tracks and artwork are saved directly into your device's persistent IndexedDB storage.
  - Full airplane mode and off-grid listening capability with zero cellular data consumption.

- **☁️ Real-Time Cloud Sync (Supabase Backend)**:
  - Keep playlists, favorites, and library tracks continuously synchronized across your Mac, iPhone, and Web in real time.
  - Row Level Security (RLS) guarantees complete personal data privacy and isolation.
  - 1-click JSON backup export and import for seamless AirDrop transfers between devices.

- **🧭 Native Two-Way Navigation Stack**:
  - Browser-style history stack with **Back (`<`)**, **Forward (`>`)**, and **Home (`🏠`)** TopBar navigation.
  - Keyboard shortcuts: <kbd>⌘</kbd> + <kbd>[</kbd> / <kbd>Alt</kbd> + <kbd>←</kbd> (Back) and <kbd>⌘</kbd> + <kbd>]</kbd> / <kbd>Alt</kbd> + <kbd>→</kbd> (Forward).

- **📋 Desktop Context Menus**:
  - Native right-click context menus on any track or playlist (Play, Add to Playlist, Remove from Playlist, Delete).

---

## 🚀 Quick Start (Local Development)

### Prerequisites

- **Node.js**: v18.0 or later (v20+ recommended)
- **npm** or **pnpm**
- **Git**
- macOS with Xcode (optional, only for building native macOS/iOS binaries)

### 1. Clone & Install Dependencies

```bash
# Clone the repository
git clone https://github.com/dat-nnguyen/real-free-music-player.git
cd real-free-music-player

# Install dependencies
npm install
```

### 2. Launch Local Development Server

```bash
# Start Vite development server (bound to 0.0.0.0 for LAN access)
npm run dev
```

- Open **[http://localhost:5173](http://localhost:5173)** in your desktop browser.
- Open **`http://<your-mac-ip>:5173`** on your iPhone or Android phone on the same Wi-Fi network.

### 3. Launch Backend Companion Server (Optional for Ingestion)

```bash
# Start the audio extraction & metadata companion service (port 3030)
npm run server
```

---

## 💻 macOS Native Desktop App

Pulse packages into a native macOS desktop application using Electron with native window styling and custom dock icon.

### Install Directly to `/Applications`

```bash
# Builds the frontend, packages the macOS app, and installs Pulse.app to /Applications
npm run install:mac
```

Once installed, launch **Pulse** anytime via Spotlight (<kbd>⌘</kbd> + <kbd>Space</kbd> &rarr; *Pulse*) or Launchpad.

### Playback recovery on macOS and Web

The shared player tries a companion's local audio file before its cloud copy, while
offline blobs remain the first choice. A source that cannot start or stops buffering
for eight seconds falls back to the next source, including HLS streams. If every
source fails, playback stops and reports an error so Play can retry it.

The equalizer resumes after audio interruptions. If its audio context fails or
cannot resume within 2.5 seconds, the player bypasses EQ and restores native
playback at the current position. Reopen the equalizer to enable it again.
The spectrum display runs at up to 30 fps and stops while paused or hidden.

After rebuilding an installed Mac app, fully quit Pulse with **⌘Q** and reopen it
to load the new player. Closing the window only hides it and keeps the old process
running. `npm run pack:mac` creates `release/mac/Pulse.app` on an Intel Mac;
Apple Silicon builds use `release/mac-arm64/Pulse.app`.

### Build Standalone `.dmg` Installer

```bash
# Compiles a distributable macOS Apple Disk Image (.dmg) in release/
npm run dist:mac
```

---

## 📲 iPhone & Mobile Installation

### Option 1: Instant Safari PWA (Recommended — Fast & Wireless)

No cables, no developer mode, and no App Store required:

1. Ensure your iPhone is connected to the same Wi-Fi network as your Mac.
2. In **Safari** on iOS, open your Mac's LAN address:
   ```text
   http://<your-mac-ip>:5173
   ```
3. Tap the **Share** button at the bottom of Safari (the square with the upward arrow `[↑]`).
4. Scroll down and tap **"Add to Home Screen"** (*Thêm vào MH chính*).
5. Tap **Add**. Pulse will appear on your home screen with its custom icon, running in full borderless mode with lock-screen media controls!

### Option 2: Native iOS Build via Xcode (Capacitor)

For an authentic native iOS app compiled via Apple Xcode:

```bash
# 1. Build the current client and sync it to the iOS native project
npm run ios:build

# 2. Open the Xcode workspace
npm run ios:open
```

In **Xcode**:
1. Connect your iPhone via USB.
2. Select your device from the target dropdown.
3. Under **Signing & Capabilities**, select your **Personal Team** (free Apple ID supported).
4. Verify **Background Modes** has `Audio, AirPlay, and Picture in Picture` checked.
5. Press **⌘ + R** to build and run on your device.

`ios:build` automatically uses your Mac's Bonjour hostname (`http://<mac-name>.local:3030`)
for the companion, so changing Wi-Fi IP addresses does not break streaming. Keep
Pulse open on the Mac and both devices on the same Wi-Fi, and allow **Local Network**
access on the iPhone. To use another companion, set `VITE_BACKEND_URL` when running
`ios:build`, or enter its address in **Sync & Wi-Fi → Test & Save**. Cloud audio and
downloaded tracks remain available without the Mac.

The native shell and CSS use one set of safe-area insets for the notch and home
indicator, including landscape. EQ and Queue open above the fullscreen player;
dragging the scrubber seeks once when released. On iPhone, adjust volume with the
hardware buttons or Control Center. Native audio interruptions suspend recovery
timers during calls/Siri, resume only when iOS permits and the user has not paused,
and pause when headphones disconnect. Returning to Pulse refreshes the displayed
playback position without automatically starting paused music.

Cached M4A files are checked again before iOS playback, including files marked as
repaired by older releases. iOS stores audio separately from track metadata so
cloud sync and duration updates do not rewrite files being played. Existing caches
are migrated locally and their durations re-measured once; no library reset is needed.
Playback and preloading reuse an unchanged cache without rewriting its audio file.
If an older cloud audio object is missing, Pulse also tries its original filename
on the configured Mac companion. Storage operations share one database connection.

Legacy MP4 downloads with both video and audio are prepared as audio-only media
before iPhone playback. The player hides the static video track without transcoding
AAC or changing sample offsets, and saves the repaired cache once. If the Mac
companion does not respond within eight seconds, downloads try the cloud source
instead of waiting for the full transfer timeout. The Mac companion also serves
repaired M4A and MP4 headers with byte-range requests, so iPhone can play and seek
in an uncached track while the rest of the file is still on the Mac.

To renew an expired development installation, rebuild and install over the existing
app with the same bundle ID and signing team; do not delete Pulse or its library.
With Xcode installed, the command-line build can use its tools without changing the
system-wide `xcode-select` setting:

```bash
npm run ios:build
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer xcodebuild \
  -project ios/App/App.xcodeproj -scheme App -configuration Release \
  -destination 'generic/platform=iOS' -derivedDataPath /tmp/pulse-ios \
  -allowProvisioningUpdates build
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer xcrun devicectl list devices
# Replace DEVICE_ID with the paired iPhone identifier from the previous command.
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer xcrun devicectl device install app \
  --device DEVICE_ID /tmp/pulse-ios/Build/Products/Release-iphoneos/App.app
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer xcrun devicectl device process launch \
  --device DEVICE_ID --terminate-existing com.datnguyen.pulse
```

Keep the iPhone unlocked and trusted over USB during installation. A disconnected
CoreDevice tunnel must be reconnected before installing, even if the paired device
is still listed. The embedded provisioning profile records the new expiration date.

For an optimized device build, select **Release** in Xcode's Run scheme. USB is
needed for installation; the installed native app then launches from the home screen.

### Download playlists for offline playback

On iPhone, open a playlist and tap the download icon while its audio sources are
reachable. Wait for **Offline playlist ready** before leaving Wi-Fi. Try a track in
Airplane Mode to confirm playback from the iPhone's local storage. A signing
renewal installed over the existing app keeps these downloads.

### Library sync over Wi-Fi

A paired Mac companion can share new tracks, audio, playlists, and added playlist
entries while the cloud is unavailable. Keep both apps open on the same trusted
Wi-Fi. The **Sync Library** button in **Sync & Wi-Fi** refreshes immediately.
Shared audio uploaded from either app is saved for offline playback after transfer.
Existing companion audio still streams from the Mac. Edits, removals, and playback
position are handled on each device.

To enable pairing on macOS, save a random 32-byte hex key in
`~/Library/Application Support/pulse-music-player/library-sync.key` with permissions
`0600`, then restart Pulse. Pass that file using `PULSE_LIBRARY_SYNC_KEY_FILE` when
running `npm run ios:build`. Install the paired build on the iPhone, let Pulse
connect once, then rebuild without the variable to remove the pairing file from
the app bundle. Keep the key private and use this companion on a trusted network.

---

## ☁️ Cloud Sync & Supabase Backend

Pulse includes cloud synchronization powered by Supabase for cross-device library and playlist parity.

When a cloud request fails, Pulse keeps the local library and waits for a complete
cloud response before reconciling tracks, playlists, and likes. Downloaded tracks
can still play from the device. With the Mac companion reachable, Pulse can also
play original audio files for tracks packaged as HLS in cloud storage.

If Cloud Sync shows a project restriction (HTTP 402), check usage and billing in
the Supabase dashboard. After the restriction is lifted, return to Pulse or use
**Cloud Sync → Sync Now** to refresh. Keep the existing Pulse installation to
retain its local library and downloads.

For a local recovery, a backup JSON contains a unique `id` and arrays named
`tracks`, `playlists`, and `likes`. Pulse imports missing records once and keeps
existing records. On Mac, quit Pulse and launch the installed app with
`open -a Pulse --env PULSE_LIBRARY_RESTORE=/path/to/backup.json`. For iPhone, set
`PULSE_LIBRARY_RESTORE` to that path while running `npm run ios:build`, then build
and install from Xcode. Rebuild without the variable after the import to remove
the backup from the app bundle. The JSON carries library records only, so audio
still needs a source such as the Mac cache.

### 1. Environment Configuration

Create a `.env` file in the project root:

```env
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-public-key
```

### 2. Database Schema Deployment

1. Create a free database at [supabase.com](https://supabase.com).
2. Navigate to the **SQL Editor** in your Supabase Dashboard.
3. Paste and execute the contents of [`supabase/schema.sql`](supabase/schema.sql):
   - Provisions `tracks`, `playlists`, `playlist_tracks`, and `likes` tables.
   - Configures the `audio-files` storage bucket.
   - Configures Row Level Security (RLS) ensuring strict isolation between user accounts.

### 3. Signing In on Devices

- Click or tap the **Sync & Wi-Fi** icon in the TopBar or bottom navigation.
- Sign in or register with your email to have your playlists and tracks sync in real time across desktop, iPhone, and web.

---

## ⌨️ Keyboard Shortcuts Reference

| Shortcut | Action |
| :--- | :--- |
| <kbd>Space</kbd> | Toggle Play / Pause |
| <kbd>&larr;</kbd> / <kbd>&rarr;</kbd> | Seek backward / forward 5 seconds |
| <kbd>&uarr;</kbd> / <kbd>&darr;</kbd> | Increase / decrease volume by 5% |
| <kbd>⌘</kbd> + <kbd>[</kbd> / <kbd>Alt</kbd> + <kbd>&larr;</kbd> | Navigate Back in history stack |
| <kbd>⌘</kbd> + <kbd>]</kbd> / <kbd>Alt</kbd> + <kbd>&rarr;</kbd> | Navigate Forward in history stack |
| <kbd>M</kbd> | Toggle Mute / Unmute |
| <kbd>L</kbd> | Like / Favorite current track |
| <kbd>E</kbd> | Open Hardware Equalizer modal |
| <kbd>/</kbd> | Focus search bar |
| <kbd>Esc</kbd> | Close active modal |

---

## 🛠️ Tech Stack & Architecture

```text
real-free-music-player/
├── electron/               # Native macOS Electron desktop integration
│   ├── main.js             # Main process, window lifecycle, dock icon
│   └── preload.js          # Secure IPC preload bridge
├── ios/App/                # Native Capacitor iOS project (Xcode workspace)
├── server/                 # Companion audio extraction & metadata backend
│   ├── controllers/        # Audio download and podcast search handlers
│   ├── services/           # yt-dlp stream extractor, RSS podcast parser
│   └── server.js           # Express API server (Port 3030)
├── src/                    # React 19 Frontend Application
│   ├── components/         # TopBar, Sidebar, PlayerBar, Library, Equalizer, Modals
│   ├── services/           # AudioEngine, IndexedDB Storage, Supabase Sync
│   ├── App.jsx             # Root application coordinator & navigation stack
│   └── index.css           # Glassmorphism design tokens, CSS variables, responsive layout
├── docs/assets/            # High-resolution screenshots and visual demos
├── build/                  # macOS and iOS high-res application icons
├── supabase/               # Database migration schema & storage policies
├── capacitor.config.json   # Native mobile packaging configuration
└── package.json            # Scripts and project dependencies
```

- **Frontend**: React 19, Lucide Icons, Vanilla CSS Glassmorphism Design System
- **Build Tooling**: Vite 8, Vitest (48 automated regression & contract tests)
- **Audio Core**: HTML5 Audio & Web Audio API (BiquadFilterNode parametric equalizer, AnalyserNode)
- **Local Vault**: IndexedDB (`idb`) persistent offline storage
- **Backend & Cloud**: Supabase (PostgreSQL, RLS, Storage), Express 4, yt-dlp
- **Native Packaging**: Electron 44 (macOS), Capacitor 7 (iOS / Android)

---

## 📦 Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Launch Vite dev server bound to `--host` for local & mobile access |
| `npm run build` | Build the optimized production client bundle into `dist/` |
| `npm run server` | Launch the audio extraction & metadata companion backend on port 3030 |
| `npm run desktop` | Launch the native desktop app with Electron in development mode |
| `npm run install:mac` | Build, package, and install `Pulse.app` directly to `/Applications` |
| `npm run dist:mac` | Package the release `.dmg` installer for macOS |
| `npm run pack:mac` | Package the macOS directory bundle without generating a DMG |
| `npm run ios:sync` | Sync frontend assets from `dist/` to the Capacitor iOS project |
| `npm run ios:build` | Build and sync iOS with the Mac's Bonjour companion address |
| `npm run ios:open` | Open the native iOS project in Xcode |
| `npm test` | Run the complete Vitest regression suite (48/48 unit & contract tests) |
| `npm run lint` | Run the code linter (`oxlint`) |

---

## 📄 License

This project is licensed under the [MIT License](LICENSE) — free for personal, educational, and open-source use.

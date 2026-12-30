# Smart ESPHome Treadmill with FTMS and Native Zwift Incline Control

[Русская версия](README.ru.md) | [**Live demo**](https://samsonovss.github.io/ESPHome-Treadmill-FTMS/) | [Releases](https://github.com/samsonovss/ESPHome-Treadmill-FTMS/releases) | [HTTP API](docs/API.md) | [MCP](docs/MCP.md) | [Telegram community](https://t.me/TreadmillSmart)

Turn an older treadmill into a modern smart training machine. An ESP32-S3 with ESPHome replaces the original console, drives the lower motor board directly over UART and talks to Zwift and other fitness apps over Bluetooth [FTMS](docs/specs/FTMS_v1.0.pdf), without bridges or companion apps. Everything runs on the board itself: a full web interface, workout programs, heart-rate control, workout history with FIT export, and one-click firmware updates from GitHub. Home Assistant is supported but not required.

https://github.com/user-attachments/assets/f829769c-47f4-4251-8f99-d2f9a6cf358a

> [!TIP]
> **[Try the web interface in your browser](https://samsonovss.github.io/ESPHome-Treadmill-FTMS/)**: the same page the treadmill serves, running on simulated data.

## Highlights

- **Multiple users**: one global active profile with a permanent ID; individual personal settings and HR zones, saved programs/routes, History and Progress. Built-in programs and public catalogs stay shared; MCP tools are profile-aware.
- **Direct Bluetooth FTMS**: Zwift, Kinomap, FitShow, Kinni and other apps connect straight to the treadmill;
- **Native Zwift incline**: the route grade physically moves the deck;
- **Built-in web interface** at the treadmill's address: live workout, programs, history, progress, settings. RU/EN, light and dark themes, works offline;
- **Workout programs**: heart-rate zone, HIIT, fartlek, your own interval plans, routes drawn on a map or picked from the Zwift catalog;
- **Heart-rate control**: pair a BLE chest strap from the web page; the treadmill adjusts speed to keep you in the zone;
- **Workout history on the board**: every run is recorded to flash and compressed (gzip) after the stop, so the 7 MB archive holds roughly 100-230 hours of running, i.e. several hundred workouts. Charts, a progress tab and **FIT export** for Strava and Garmin Connect ([what goes into the FIT file](docs/WEB_UI.md#fit-export));
- **One-click updates**: treadmill and display firmware update over Wi-Fi from GitHub releases;
- **AI agent access (MCP)**: Claude and other agents can read workouts and create programs; they cannot move the belt;
- **Optional Nextion touchscreen**, **Home Assistant** integration, **laser ToF** user-position and safety zone, optical speed feedback, motor temperature monitoring;
- **Fully local**: no cloud, no account.

## Architecture

```mermaid
flowchart LR
    Apps[Zwift / Kinomap / other FTMS apps]
    Web[Browser: built-in web UI]
    HA[Home Assistant - optional]
    AI[AI agent - MCP]
    HR[BLE heart-rate strap]
    GH[GitHub releases]
    ESP[ESP32-S3 + ESPHome]
    Display[Nextion]
    Sensors[VL53L1X / FC-33 / DS18B20]
    Board[Treadmill motor controller]

    Apps <-->|BLE FTMS / RSC| ESP
    Web <-->|HTTP / SSE| ESP
    HA <-->|ESPHome API| ESP
    AI -->|HTTP /mcp| ESP
    HR -->|BLE Heart Rate| ESP
    GH -->|firmware updates| ESP
    Display <-->|UART| ESP
    Sensors --> ESP
    ESP <-->|UART SETSPD / SETINC| Board
```

The ESP32-S3 is the central controller. It takes commands from the web page, the display, workout programs or fitness apps, sends them to the motor controller and publishes telemetry back to every client.

## Quick Start

No compiling needed: every release ships a ready-made firmware.

> [!IMPORTANT]
> **The first install must be done over USB.** The firmware uses its own flash layout (a partition for workout history), so an older build cannot be converted over Wi-Fi. After this one USB flash, all later updates come over Wi-Fi with one click.

1. **Wire the board** (see [Hardware](#hardware) and [Wiring](#wiring)). Check your motor board's voltage levels first.
2. **Flash over USB.** Plug the board into a computer and open the **[install page](https://samsonovss.github.io/ESPHome-Treadmill-FTMS/install/)** in Chrome or Edge: *Connect and install*, one click. Alternatively, download `treadmill-fw-<version>.factory.bin` from the [latest release](https://github.com/samsonovss/ESPHome-Treadmill-FTMS/releases) and flash it with [ESPHome Web](https://web.esphome.io).
3. **Connect to Wi-Fi.** The board opens the **`Treadmill Setup`** hotspot. Join it, pick your home network and enter the password. It is stored on the board and survives updates.
4. **Open the treadmill's address** in a browser (shown in your router, or `http://treadmill.local`). Done: from now on, *Settings → System* shows new firmware versions and installs them over Wi-Fi.

**A Nextion display is optional.** When [building from source](docs/BUILD.md#display-selection), set `display_mode` to `"0"` for web and Bluetooth FTMS without a display, or `"1"` for Nextion (default). `"2"` is reserved for future LVGL support and cannot be selected yet. The [USB web installer](https://samsonovss.github.io/ESPHome-Treadmill-FTMS/install/) offers both variants starting with beta.13.

Before the first run, test stopping, minimum speed and incline reset **without a person on the belt**.

Details: [installation guide](docs/INSTALL.md) · [building from source](docs/BUILD.md).

## Web Interface

### 1.0.0-beta.19 · [Changes](CHANGELOG.md)

**3D routes (beta).** Start a GPS route, open the full-screen map and tap **3D**. Switch back to **2D** at the same point without pausing. The route and terrain follow real map and elevation data. The browser builds the scenery around them: road surfaces, trees, water, buildings and rocky slopes. This is a stylized view, not a street-level photograph. The runner follows the speed reported to Nextion and FTMS, with or without a belt sensor. Follow from behind, switch to first person or look down from above.

Use the right panel to change detail, daylight, sunset or evening lighting, shadows and camera motion. Ultra offers individual effects; try **Lite** on slower devices. The larger map buttons stack on narrow screens. 3D requires WebGL and internet access: the browser requests nearby map features from OpenStreetMap via Overpass and elevation tiles from AWS. If 3D cannot load, the map returns to 2D. Visual slopes do not control the motor or change the workout.

**Controls:** set render resolution, anti-aliasing and texture quality in the Graphics panel. Normal STOP requests belt braking before lowering the incline. The PSA15H-0200 command multiplier is available again; see the [changelog](CHANGELOG.md) for NS3 limits.

![Runner on a green mountain trail in the 3D route view](docs/images/releases/beta.19/green-trail.png)

**First installation:** fixed unavailable profiles and endless loading in History and Progress on a blank device. The firmware initializes the workout archive only after verifying that the entire partition is erased. A storage error is shown instead of erasing existing data.

#### Workouts and hardware

The workout controls, history and charts adapt to desktop, tablet and phone screens. Use the full-screen map to edit a route or follow it during a run. In a web profile, enter a date of birth for automatic age calculation and choose a BLE heart-rate monitor. Several profiles can share one monitor.

**FC-33:** open **Settings → Speed** and use the diagram to enter the measured drive dimensions and encoder slot count. The previous percentage correction is no longer applied. If you used a value other than 100%, check the measurements and verify belt speed independently.

**Original YPOO YP-M2352 console (experimental):** both standard builds include the adapter, disabled by default. Leave it off on unrelated hardware. On a verified installation, stop the belt, change **Settings → Consoles → Original console**, wait for confirmation and reboot. One switch controls speed and incline sync and safety-key monitoring. The panel shows input signals and the standard output assignments. A key or link fault requests a pause, not an automatic restart. Tested in simulation only. Keep the independent hardware cutoff. See [wiring, bench checks and custom builds](docs/ypoo-contributing.md).

The treadmill serves its own interface on port 80. The interface and all seven languages are built into the firmware and work offline: English, Russian, Japanese, Simplified Chinese, Brazilian Portuguese, Vietnamese and Spanish. Only optional extras (map tiles, route building, update checks) go online.

With a VL53L1X or TOF400C position sensor installed, open **Settings → Belt** for guided RunFree belt calibration and zone settings. This works with or without a Nextion display.

| Tab | What it does |
|---|---|
| **Workout** | Live speed, incline, heart rate and zones on one chart; start/stop, manual control, route map and elevation ahead |
| **Programs** | Ready-made and your own programs: pulse zone, HIIT, fartlek, interval plans, map routes and the Zwift route catalog |
| **History** | Every saved workout with charts and a summary; download FIT or CSV; delete to a recoverable trash |
| **Progress** | Weekly/monthly/yearly volume, training load, intensity distribution, fitness trend, consistency |
| **Settings** | Your profile and HR zones, heart-rate strap pairing, treadmill tuning, display and firmware updates, AI agent connection |

Try it: **[live demo](https://samsonovss.github.io/ESPHome-Treadmill-FTMS/)**. More in the [web interface guide](docs/WEB_UI.md).

**Full screen as an app (PWA).** The page ships a web app manifest, icons and a service worker, so it can be added to the home screen and open without browser bars:

- **iPhone / iPad:** Safari → Share → *Add to Home Screen*. Works over plain `http://<treadmill-ip>`.
- **Android, Windows, macOS (Chrome, Edge):** browsers install web apps only over HTTPS. Put the treadmill behind your own HTTPS reverse proxy (Keenetic domain, Home Assistant with NGINX/Caddy, etc.) on a subdomain, then use *Install app*. The proxy must pass `/events` (server-sent events) unbuffered. The service worker caches nothing, so firmware updates always show the new interface.


## Workout Modes

- manual control and **Free Run** (belt speed follows your position, laser ToF);
- **Pulse Zone**: the treadmill adjusts speed to hold your heart rate in the selected zone, with warm-up and cool-down;
- **HIIT**: work and recovery by time or by heart rate;
- **Fartlek**: random speed and incline surges within your limits, with presets;
- **Your own programs**: build interval plans in the web editor; they are saved on the board;
- **Routes**: draw a running route on the map right in the web interface (map tiles and elevation need internet) or pick one from the [Zwift route catalog](route_profiles/); routes are saved on the board, and the incline follows the elevation profile;
- **native Zwift incline** control.

Treadmill behavior profiles: speed correction (`Soft`, `Precise`, `Aggressive`) and acceleration (`Soft`, `Normal`, `Fast`, `Technogym`).

## Supported Applications

| Feature | Zwift | Kinomap | FitShow | Kinni |
|---|---:|---:|---:|---:|
| Treadmill discovery over BLE | ✅ | ✅ | ✅ | ✅ |
| Speed, distance and heart-rate reporting | ✅ | ✅ | ✅ | ✅ |
| Start / pause / stop from the application | ➖ | ✅ | ✅ | ✅ |
| Target-speed and incline control from the application | ➖ | ✅ | ✅ | ✅ |
| Automatic route-grade incline control | ✅ | ✅ | ✅ | ✅ |
| Native Zwift route-grade incline control | ✅ | ➖ | ➖ | ➖ |

✅ tested and working; ➖ not applicable. Kinomap tested on Android and iOS. Other FTMS apps may use different characteristics and commands.

Standard FTMS covers all these apps. Native incline in Zwift additionally uses a Wahoo KICKR RUN compatibility profile: Zwift sends route grade through the Wahoo Run service, not the FTMS incline command.

### Zwift Automatic Incline

The current route grade comes from Zwift and is mapped to the treadmill's physical incline level. Settings: `Zwift Auto Incline`, `Treadmill Maximum Incline Level`, `Treadmill Real Grade At Maximum`, `Zwift Incline Intensity` (0-100%).

A treadmill level of `15` is not necessarily a real `15%` grade. Measure the actual rise and calibrate before enabling automatic incline. See [Zwift setup and incline calibration](docs/guides/ZWIFT.md).

<details>
  <summary><b>Zwift demonstration</b></summary>
  <p align="center">
    <img src="docs/images/Zwift.gif" alt="Treadmill connected to Zwift" width="80%">
  </p>
</details>

## Treadmill Compatibility

Developed for a treadmill with a PSA(xx)-family motor board accepting commands such as:

```text
[SETSPD:010]  -> 1.0 km/h
[SETINC:050]  -> incline level 5.0
```

Another treadmill can be adapted when its control interface is accessible, but having a UART does not make it compatible. Voltage levels, baud rate, packet format, commands, feedback and safe limits must be identified first. See the [UART parsing guide](docs/guides/UART_PARSING.md).

> [!IMPORTANT]
> Reverse-engineering the control protocol is usually the hardest part of adapting this project to another treadmill board.

## Hardware

Core components:

- ESP32-S3 with **16 MB flash and 8 MB octal PSRAM** (`N16R8` modules, e.g. ESP32-S3-DevKitC-1-N16R8). Boards with less flash or with quad PSRAM (`N16R2`, `N8R2`) will not run this firmware;
- treadmill with access to the lower motor controller interface;
- bidirectional logic-level converter;
- step-down power converter;
- BLE heart-rate strap.

Optional: Nextion `NX4880E043-011C` (4.3-inch, 800 × 480), VL53L1X/TOF400C (Free Run, safety zone, display control), FC-33 (real-speed measurement), DS18B20 (motor temperature), 3D-printed enclosure and mounts.

<details>
  <summary><b>Component photos</b></summary>
  <p align="center">
    <img src="docs/images/esp32-s3.png" alt="ESP32-S3" width="30%">
    <img src="docs/images/nextion_display.png" alt="Nextion display" width="30%">
    <img src="docs/images/vl53l1x.png" alt="VL53L1X" width="30%">
  </p>
  <p align="center">
    <img src="docs/images/2-channel_level_shifter.png" alt="Logic-level converter" width="30%">
    <img src="docs/images/LM2596S.jpg" alt="LM2596S step-down converter" width="30%">
    <img src="docs/images/FC-33_speed_sensor.jpg" alt="FC-33 optical sensor" width="30%">
  </p>
</details>

## Wiring

<p align="center">
  <img src="docs/images/connection.png" alt="ESP32-S3 treadmill wiring diagram" width="85%">
</p>

| Function | ESP32-S3 |
|---|---|
| Nextion RX/TX | GPIO1 / GPIO2 |
| Treadmill board TX/RX | GPIO17 / GPIO18 |
| I2C SDA/SCL | GPIO12 / GPIO11 |

Never feed 5 V or 12 V directly into ESP32-S3 GPIO pins.

## Integrations

- **Home Assistant**: the treadmill appears as an ESPHome device with all controls and sensors. The private build uses API encryption; see [building from source](docs/BUILD.md).
- **HTTP API**: live state over the standard ESPHome REST/SSE, plus workout archive and program endpoints. See the [API reference](docs/API.md) ([OpenAPI](docs/openapi.yaml)).
- **AI agents (MCP)**: `http://<treadmill>/mcp` lets Claude and other MCP clients list workouts, read summaries and save programs. See [MCP](docs/MCP.md).

> [!WARNING]
> The web interface, API and MCP have no authentication. Use them only on a trusted home network.

<details>
  <summary><b>Home Assistant, Nextion and the finished treadmill</b></summary>
  <p align="center">
    <img src="docs/images/hassio.png" alt="Home Assistant treadmill control interface" width="80%">
  </p>
  <p align="center">
    <img src="docs/images/nextion_desine.png" alt="Nextion display interface" width="80%">
  </p>
  <p align="center">
    <img src="docs/images/treadmill/1.jpg" width="30%" alt="Finished treadmill, view 1">
    <img src="docs/images/treadmill/2.jpg" width="30%" alt="Finished treadmill, view 2">
    <img src="docs/images/treadmill/3.jpg" width="30%" alt="Finished treadmill, view 3">
  </p>
</details>

Videos: [control dashboard overview](https://youtube.com/shorts/wjRsA46usog) · [treadmill running](https://youtube.com/shorts/QqvJLKn4GOk).

## Repository Layout

- [`esphome/`](esphome/): firmware
  - `treadmill-public.yaml`: build used for releases (no secrets, Wi-Fi setup hotspot);
  - `treadmill.yaml`: private build with your own Wi-Fi/API/OTA secrets ([`secrets.example.yaml`](esphome/secrets.example.yaml));
  - [`packages/`](esphome/packages/): hardware, sensors, BLE/FTMS, programs, recorder, display, updates;
  - `*.h`: C++ parts (web page, recorder, programs, routes, MCP, motor);
  - [`components/`](esphome/components/): local BLE server patch for FTMS/Zwift;
- [`web-ui/`](web-ui/): web interface sources; `generate.py` builds `esphome/treadmill_dashboard.h`;
- [`nextion_display/`](nextion_display/): display source, HMI and compiled TFT;
- [`route_profiles/`](route_profiles/): Zwift running routes (map + elevation) for the route catalog;
- [`tools/`](tools/): release script;
- [`3d-models/`](3d-models/): printable enclosure and sensor mounts;
- [`PCB/`](PCB/): future PCB design materials;
- [`docs/`](docs/): guides, API reference, FTMS specification.

## Roadmap

- cadence measurement.

Completed work is recorded in the [release notes](https://github.com/samsonovss/ESPHome-Treadmill-FTMS/releases).

## Author, Community and Support

Created by [Anton Samsonov](https://t.me/samsonovss). Discussion, builds and help: [Treadmill Smart](https://t.me/TreadmillSmart).

The project is developed in the author's free time and funded personally. If it has been useful to you, any contribution helps pay for components, prototypes, test equipment and documentation:

- PayPal: `samsonov@hotmail.com`
- BTC: `bc1q3cza0kasutzes4hfddxuclmd9ghn5v7zw2nr5c`

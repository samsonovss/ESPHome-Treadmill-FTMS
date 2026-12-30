# ESPHome Treadmill FTMS

[Русский](README.ru.md) · [Installation](docs/INSTALL.md) · [Releases](https://github.com/samsonovss/ESPHome-Treadmill-FTMS/releases) · [Community](https://t.me/TreadmillSmart)

**Turn an ordinary treadmill into a smart trainer.** An ESP32-S3 running ESPHome replaces the console on a compatible treadmill and connects directly to **Zwift, Kinomap** and other apps over **Bluetooth FTMS**. No bridge or companion app needed.

With access to **native incline control in Zwift**, you’ll feel the deck rise as you climb in the game. Prefer to run without a fitness app? Start a workout right in your browser.

<p align="center">
  <a href="https://samsonovss.github.io/ESPHome-Treadmill-FTMS/"><img src="docs/images/readme/demo-en.svg" alt="Try the demo"></a>
  <a href="https://samsonovss.github.io/ESPHome-Treadmill-FTMS/install/"><img src="docs/images/readme/usb-en.svg" alt="Install via USB"></a>
</p>

<p align="center"><sub>The demo simulates a treadmill. To install, use Chrome or Edge on a computer.</sub></p>

## 3D GPS routes (beta)

![A runner on a tree-lined path in the 3D route view](docs/images/readme/route-3d.jpg)

<sub>© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) · AWS Terrain Tiles</sub>

Open a GPS route in full screen and tap **3D**. Your browser renders real roads and terrain and adds buildings and trees based on map data. Run in first person or follow the runner, and adjust lighting and graphics as you go.

3D requires WebGL and internet access. Switching back to **2D** keeps your workout running, preserves your position and leaves the incline unchanged.

## Highlights

- **Native Zwift incline.** The deck follows the route grade. [Calibrate the incline](docs/guides/ZWIFT.md) before enabling it.
- **Standalone web interface.** Control the treadmill from a phone, tablet or computer. Everyday workouts need no internet connection, account or Home Assistant.
- **Training.** Pair a BLE heart-rate monitor and let the treadmill adjust speed to keep you in your target zone. Choose HIIT, fartlek, custom intervals, GPS routes or the [Zwift route library](route_profiles/).
- **Individual profiles.** Each runner gets their own programs, history and progress charts. Workouts stay on the board and export to [FIT](docs/WEB_UI.md#fit-export) or CSV.
- **Home Assistant** is optional. Connect the treadmill as an ESPHome device to access its controls and sensors.
- **AI agents via [MCP](docs/MCP.md)** can read workout summaries and save programs. They cannot start the belt.
- **Seven languages:** English, Russian, Spanish, Brazilian Portuguese, Japanese, Simplified Chinese and Vietnamese.
- **Original [YPOO YP-M2352](docs/ypoo-contributing.md) console** support includes speed and incline sync. It’s experimental, disabled by default and tested only in simulation.

## Quick Start

**Check compatibility first.** Use an **ESP32-S3 N16R8** with 16 MB flash and 8 MB octal PSRAM. `N16R2` and `N8R2` are not supported. The motor controller must speak a compatible PSA(xx) protocol. A UART connector alone is not enough.

1. **[Check the wiring](docs/INSTALL.md#wiring).** Verify voltage levels and the controller protocol. Use a step-down converter and a bidirectional logic-level converter.
2. **[Install via USB](https://samsonovss.github.io/ESPHome-Treadmill-FTMS/install/).** Disconnect the ESP32-S3 from the motor controller. Choose Nextion or no display. The first install requires USB. Later updates use Wi-Fi. No compilation needed.
3. **[Set up Wi-Fi](docs/INSTALL.md#2-wi-fi-setup)** through `Treadmill Setup`, then open `http://treadmill.local` or the board’s IP address.

> [!WARNING]
> Unplug the treadmill before wiring. Never apply 5 V or 12 V to GPIO pins. Keep an independent emergency stop. **Test STOP, minimum speed and incline reset with nobody on the belt.** The web interface, API and MCP have no authentication. Use a trusted network only.

[Installation and troubleshooting](docs/INSTALL.md) · [Display selection](docs/BUILD.md#display-selection) · [Build from source](docs/BUILD.md)

## Fitness app compatibility

| Feature | Zwift | Kinomap | FitShow | Kinni |
|---|---:|---:|---:|---:|
| Bluetooth discovery | ✅ | ✅ | ✅ | ✅ |
| Speed, distance and heart rate | ✅ | ✅ | ✅ | ✅ |
| Start, pause and stop | ➖ | ✅ | ✅ | ✅ |
| Set speed and incline via FTMS | ➖ | ✅ | ✅ | ✅ |
| Automatic incline by route grade | ✅¹ | ✅ | ✅ | ✅ |
| Native Zwift incline | ✅¹ | ➖ | ➖ | ➖ |

✅ Tested · ➖ Not applicable. Kinomap was tested on Android and iOS. Other FTMS apps may support different features.

¹ **Zwift:** automatic incline requires the option to select `KICKR RUN` for controllable incline on the pairing screen. Zwift sends the grade through the Wahoo Run service rather than the standard FTMS incline command.

<details>
<summary><b>Zwift incline setup and calibration</b></summary>

The firmware uses a Wahoo KICKR RUN compatibility profile for native incline.

The current route grade comes from Zwift and is mapped to the treadmill's physical incline level. Settings: `Zwift Auto Incline`, `Treadmill Maximum Incline Level`, `Treadmill Real Grade At Maximum`, `Zwift Incline Intensity` (0-100%).

A treadmill level of `15` is not necessarily a real `15%` grade. Measure the actual rise and calibrate before enabling automatic incline. See [Zwift setup and incline calibration](docs/guides/ZWIFT.md).

<p align="center">
    <img src="docs/images/Zwift.gif" alt="Treadmill connected to Zwift" width="80%">
  </p>

</details>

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

<details>
<summary><b>Integrations, API and source code</b></summary>

- **Home Assistant**: the treadmill appears as an ESPHome device with all controls and sensors. The private build uses API encryption; see [building from source](docs/BUILD.md).
- **HTTP API**: live state over the standard ESPHome REST/SSE, plus workout archive and program endpoints. See the [API reference](docs/API.md) ([OpenAPI](docs/openapi.yaml)).
- **AI agents (MCP)**: `http://<treadmill>/mcp` lets Claude and other MCP clients list workouts, read summaries and save programs. See [MCP](docs/MCP.md).

[Bluetooth FTMS specification](docs/specs/FTMS_v1.0.pdf)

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

**Planned:** cadence measurement.

</details>

## Guides and reference

[Web interface](docs/WEB_UI.md) · [UART](docs/guides/UART_PARSING.md) · [Home Assistant](docs/INSTALL.md#home-assistant-optional) · [HTTP API](docs/API.md) · [MCP](docs/MCP.md) · [Changelog](CHANGELOG.md)

<details>
<summary><b>Workout modes, dashboard and home screen app</b></summary>

- manual control and **Free Run** (belt speed follows your position, laser ToF);
- **Pulse Zone**: the treadmill adjusts speed to hold your heart rate in the selected zone, with warm-up and cool-down;
- **HIIT**: work and recovery by time or by heart rate;
- **Fartlek**: random speed and incline surges within your limits, with presets;
- **Your own programs**: build interval plans in the web editor; they are saved on the board;
- **Routes**: draw a running route on the map right in the web interface (map tiles and elevation need internet) or pick one from the [Zwift route catalog](route_profiles/); routes are saved on the board, and the incline follows the elevation profile;
- **native Zwift incline** control.

Treadmill behavior profiles: speed correction (`Soft`, `Precise`, `Aggressive`) and acceleration (`Soft`, `Normal`, `Fast`, `Technogym`).

The workout controls, history and charts adapt to desktop, tablet and phone screens. Use the full-screen map to edit a route or follow it during a run. In a web profile, enter a date of birth for automatic age calculation and choose a BLE heart-rate monitor. Several profiles can share one monitor.

| Tab | What it does |
|---|---|
| **Workout** | Live speed, incline, heart rate and zones on one chart; start/stop, manual control, route map and elevation ahead |
| **Programs** | Ready-made and your own programs: pulse zone, HIIT, fartlek, interval plans, map routes and the Zwift route catalog |
| **History** | Every saved workout with charts and a summary; download FIT or CSV; delete to a recoverable trash |
| **Progress** | Weekly/monthly/yearly volume, training load, intensity distribution, fitness trend, consistency |
| **Settings** | Your profile and HR zones, heart-rate strap pairing, treadmill tuning, display and firmware updates, AI agent connection |

**Full screen as an app (PWA).** The page ships a web app manifest, icons and a service worker, so it can be added to the home screen and open without browser bars:

- **iPhone / iPad:** Safari → Share → *Add to Home Screen*. Works over plain `http://<treadmill-ip>`.
- **Android, Windows, macOS (Chrome, Edge):** browsers install web apps only over HTTPS. Put the treadmill behind your own HTTPS reverse proxy (Keenetic domain, Home Assistant with NGINX/Caddy, etc.) on a subdomain, then use *Install app*. The proxy must pass `/events` (server-sent events) unbuffered. The service worker caches nothing, so firmware updates always show the new interface.

</details>

<details>
<summary><b>Hardware, sensors and the experimental YPOO console</b></summary>

Developed for a treadmill with a PSA(xx)-family motor board accepting commands such as:

```text
[SETSPD:010]  -> 1.0 km/h
[SETINC:050]  -> incline level 5.0
```

Another treadmill can be adapted when its control interface is accessible, but having a UART does not make it compatible. Voltage levels, baud rate, packet format, commands, feedback and safe limits must be identified first. See the [UART parsing guide](docs/guides/UART_PARSING.md).

Optional: Nextion `NX4880E043-011C` (4.3-inch, 800 × 480), VL53L1X/TOF400C (Free Run, safety zone, display control), FC-33 (real-speed measurement), DS18B20 (motor temperature), 3D-printed enclosure and mounts.

**FC-33:** open **Settings → Speed** and use the diagram to enter the measured drive dimensions and encoder slot count. The previous percentage correction is no longer applied. If you used a value other than 100%, check the measurements and verify belt speed independently.

**Original YPOO YP-M2352 console (experimental):** both standard builds include the adapter, disabled by default. Leave it off on unrelated hardware. On a verified installation, stop the belt, change **Settings → Consoles → Original console**, wait for confirmation and reboot. One switch controls speed and incline sync and safety-key monitoring. The panel shows input signals and the standard output assignments. A key or link fault requests a pause, not an automatic restart. Tested in simulation only. Keep the independent hardware cutoff. See [wiring, bench checks and custom builds](docs/ypoo-contributing.md).

With a VL53L1X or TOF400C position sensor installed, open **Settings → Belt** for guided RunFree belt calibration and zone settings. This works with or without a Nextion display.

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

<details>
<summary><b>Photos and videos</b></summary>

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

Videos: [control dashboard overview](https://youtube.com/shorts/wjRsA46usog) · [treadmill running](https://youtube.com/shorts/QqvJLKn4GOk) · [Project video](https://github.com/user-attachments/assets/f829769c-47f4-4251-8f99-d2f9a6cf358a)

</details>

## Author, Community and Support

Created by [Anton Samsonov](https://t.me/samsonovss). Discussion, builds and help: [Treadmill Smart](https://t.me/TreadmillSmart).

The project is developed in the author's free time and funded personally. If it has been useful to you, any contribution helps pay for components, prototypes, test equipment and documentation:

- PayPal: `samsonov@hotmail.com`
- BTC: `bc1q3cza0kasutzes4hfddxuclmd9ghn5v7zw2nr5c`

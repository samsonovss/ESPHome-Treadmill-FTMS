# YPOO YP-M2352 — experimental console adapter

Based on the owner’s v23 protocol and key synchronizer. Not validated on the physical YPOO.
Default off. Select Settings → Consoles → Original console while stationary, wait for the setting to save, then reboot. Changing the selection blocks starts until reboot or cancellation. With the profile off the pins are not allocated. Diagnostics only displays received signals.

## Experimental console wiring

> [!WARNING]
> **Do not wire the treadmill from this drawing alone.** A project contributor added the YPOO console to the original diagram. The YP-M2352 firmware integration is experimental and has been tested only in simulation, not on the physical console. **Keep an independent, hardwired emergency stop. Never permanently bridge S/W to VCC.** A software pause cannot replace the hardware cutoff.
>
> The GPIO47 tap appears to be on the **VCC side** of the magnetic switch. A constant supply could leave the input HIGH even with the key removed. The `33k/12k` block does not show a complete divider or its ground reference. With the drive disconnected, verify that removing the key pulls GPIO47 LOW. Verify the independent cutoff separately.

Compare the drawing with the [standard ESP32-S3 pinout](../esphome/packages/01-board-standard.yaml) and [YPOO signal settings](../esphome/packages/82-console-ypoo.yaml). Directions are relative to the ESP32-S3.

| GPIO | Firmware function | What to check in the drawing |
|---|---|---|
| 4 / 5 | Inputs: pulse frames on 4, D5 UART RX (115200, 8N1) on 5 | The 12 V half-duplex sketch labels the branches RX/TX. **Neither GPIO transmits.** Verify both received signals after level conversion; the drawing does not identify a confirmed D5 source. |
| 6 | Heartbeat output, 38 Hz, 15.2% duty cycle | The 5 V watchdog label is on the console side of the converter. |
| 47 | Required safety-key input, LOW on removal or loss of signal | Verify the switched signal, not just the presence of supply voltage. |
| 7, 39 / 40, 41 / 42 | Isolated button emulation: toggle, speed − / +, incline − / + | **Not shown.** The handrail buttons on GPIO9/10 and GPIO13/14 are separate inputs. GPIO7 is not an emergency stop. |

Unplug the treadmill before wiring. Verify isolation and **3.3 V logic** at every ESP32-S3 input, including the optional FC-33 output shown with a 5 V supply. Never apply 5 V or 12 V to a GPIO. The 85 °C label is the default motor temperature threshold, not a fixed cutoff; protection must be enabled.

[![Contributor’s YPOO YP-M2352 console diagram, incomplete — read the safety notes above](images/ypoo-yp-m2352-wiring.png)](images/ypoo-yp-m2352-wiring.png)

## Reading the console panel

One switch controls console sync and safety-key monitoring together. It shows the saved selection, not the current hardware state. **Reboot required** means the change is pending. The panel is absent in builds with `console_model: "none"`. Nextion is optional; the diagram is not a connection test.

- **Waiting** can mean initial acquisition or missing feedback. **Ready** does not mean the belt is moving. During a workout, distinguish synchronization in progress from a synchronization error.
- The line counter reports fresh D5 and pulse data, not a safety verdict. A dash means no current value. `LOW` can mean a removed key or a wiring fault; `HIGH` alone does not prove that the safety circuit works.
- Output labels describe standard-board assignments, not measured signals. For custom boards check `01-board-custom.yaml`. After a key or link fault, check both inputs and the independent cutoff before requesting a manual restart.

## Bench checks and standard wiring

Test first on a bench with the motor drive disconnected. Confirm idle on both channels and the key input before requesting a start. GPIO6 supplies 38 Hz at 15.2%; GPIO7 is a single toggle. GPIO40/39 and 42/41 mirror speed and incline through isolated key inputs. GPIO4 sees pulse frames and GPIO5 receives 115200 baud D5. An external start requires a new countdown and RUN on both channels, not a stale RUN. Local requests wait for both confirmations. Native manual start uses 1 km/h before workout settings; ESP programs retain priority. Manual changes require repeated D5 feedback and matching wire speed. The key input is mandatory. A key or link fault pauses a running workout; restoring a signal must not start motion. Test cancellation during countdown, pause, stop, link loss, key removal and restart before connecting a drive. Free-run and motor calibration are unavailable in this mode. This is not a replacement for a hardwired cutout or a guarantee of matching console clocks.

For corrections, send a small diff against the current project revision:

- `esphome/packages/01-board-custom.yaml`: GPIO assignments (numbers only). Select `board_profile: "custom"` in `00-core.yaml` before using this file. Never edit the standard mapping for a custom PCB.
- `esphome/packages/82-console-ypoo.yaml`: input polarity, D5 rate and heartbeat parameters.
- `esphome/ypoo_sync.h`: feedback and timing of optocoupler key presses.
- `esphome/packages/ypoo_protocol.h`: GPIO4 pulse encoding and D5 framing/checksum.
- Include a test packet and expected result if the format changes. Mention the board revision and whether Nextion is fitted. Do not send secrets or a whole old firmware tree.

Do not change the shared guard, override safety inputs, or bypass the motor board's independent safety circuit. On the standard profile GPIO47 LOW is a separate safety input. With YPOO selected all profile pins, including console outputs and Nextion pins, must be distinct. The build rejects duplicate or reserved S3 pins. A successful build does not verify physical wiring. GPIO7 is a toggle, not a dedicated stop line. Never connect 12 V to an ESP32 pin. Validate isolation, levels and startup states on a bench with the drive disconnected.

A local source edit requires a new build. Official OTA replaces local code; a fix persists in official updates only after review, merge and a new release. Do not replace a working custom build with a public image that lacks the required hardware integration.

## Build selection

In `esphome/packages/00-core.yaml`, choose `display_mode: "1"` (Nextion) or `"0"` (headless), independently of `console_model: "ypoo_m2352"` (includes the active adapter and read-only diagnostics) or `"none"` (excludes receiver and controls). The two official variants use `board_profile: "standard"` and `console_model: "ypoo_m2352"`. The saved selection is applied at boot. Disabling also requires a reboot. A custom board or a build without the console omits the public firmware update feed. Update those builds manually using the matching hardware configuration. Keep a copy of the custom pin file outside the checkout. This profile targets the same ESP32-S3, not other MCU families.

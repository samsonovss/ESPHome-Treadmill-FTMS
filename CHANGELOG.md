# Changelog

## 1.0.0-beta.20

### English

- **Speed sensor:** choose FC-33 or Hall in Settings → Speed, just above the mechanical settings. FC-33 remains the default. The two sensors share one GPIO and keep separate calibration values. Connect only one sensor at a time; the GPIO input is 3.3 V, not 5 V.
- **Hall setup:** enter pulses per front shaft revolution and the roller diameter under the belt. The diagram shows the sensor and magnets on the front pulley, with two magnets opposite each other for two pulses. Hall support was tested in simulation, not on physical hardware.
- **3D map:** a compact 2D mini-map shows your position, color-coded gradients, current incline and distance to the next change. The heart-rate card shows the active zone and calories. Nearby shows only your selected profile; this is not multiplayer.
- **Scenery:** more regional vegetation, crops, shoreline details, buildings and mapped infrastructure. Improved distant city views. Wooden paths no longer get railings simply because they are near water.
- **Roads and rendering:** smoother bends, curbs and local road elevation changes without altering the route or treadmill incline. Reduced flicker on doors, tall facades and water behind railings. The 3D and 3D+ presets are now called Standard and Medium; quality settings are unchanged.
- **Documentation:** refreshed quick start and added a contributor wiring diagram for the experimental YPOO YP-M2352 console. The diagram is not hardware-verified. Keep an independent emergency stop.

### Русский

- **Датчик скорости:** в разделе «Настройки → Скорость» перед параметрами механики можно выбрать FC-33 или Hall. По умолчанию остаётся FC-33. Вход GPIO общий, настройки хранятся отдельно. Подключайте только один датчик. На вход GPIO нельзя подавать 5 В — допустимый уровень 3,3 В.
- **Настройка Hall:** укажите число импульсов за оборот переднего вала и диаметр ролика под полотном. На схеме видны датчик и магниты на переднем шкиве. При двух импульсах магниты показаны напротив друг друга. Hall проверен на имитаторе, не на реальной дорожке.
- **Карта в 3D:** компактная 2D-мини-карта показывает положение бегуна, уклоны цветом, текущий наклон в процентах и расстояние до его смены. На карточке пульса видны активная зона и калории. В списке «Рядом» пока только выбранный профиль — это не сетевой режим.
- **Окружение:** больше региональных растений, сельскохозяйственных культур, деталей берегов, зданий и объектов инфраструктуры по данным карты. Улучшен дальний план города. Близость к воде больше не добавляет перила на деревянные дорожки автоматически.
- **Дороги и графика:** сглажены повороты, бордюры и мелкие перепады высоты дорог без изменения маршрута и наклона дорожки. Уменьшено мерцание дверей, фасадов высоток и воды за ограждениями. Пресеты 3D и 3D+ переименованы в Standard и Medium без изменения качества.
- **Документация:** обновлён быстрый старт, добавлена схема участника для экспериментального подключения консоли YPOO YP-M2352. Схема не проверена на оборудовании. Сохраните независимую аварийную остановку.

## 1.0.0-beta.19

### English

- **3D routes (beta):** switch between 2D and a 3D world on the full-screen GPS map without losing position. Real roads and elevation guide procedurally generated scenery. Follow the animated runner, use first person or switch to an overhead camera.
- **Graphics:** choose detail up to Ultra, day, sunset or evening, shadows and individual effects. Lite reduces the load. The browser handles rendering; if WebGL or map data are unavailable, the workout continues in 2D.
- **Touch controls:** larger map and camera buttons, stacked on narrow screens. Smoother movement in both 2D and 3D.
- **First installation:** fixed unavailable profiles and endless loading in History and Progress on a blank device. The firmware initializes the workout archive only after verifying that the entire partition is erased. A storage error is shown instead of erasing existing data.
- **Graphics and motion:** adjust render resolution, anti-aliasing, textures and effects in one panel. Scenery loads more smoothly, with regional vegetation and improved roofs and windows. The map and runner use the speed reported to Nextion and FTMS, even without a belt sensor. On iPad the FPS counter moves under Graphics.
- **Normal STOP:** the controller now requests belt braking first, before returning the incline to zero. This sequence does not require an FC-33 sensor. Pause and emergency stop are unchanged.
- **PSA15H-0200:** restored the SETSPD command multiplier (default 1.0). The software accepts NS3 values from 10 to 1000; the default remains 20. The upper limit is not a hardware rating. Only use values supported by your board and motor.

### Русский

- **Маршруты в 3D (бета):** на полноэкранной GPS-карте можно переключаться между 2D и 3D без потери позиции. Реальные дороги и рельеф дополняет процедурное игровое окружение. Камера следует за бегуном, показывает путь от первого лица или сверху.
- **Графика:** детализация до Ultra, день, закат и вечер, тени и отдельные эффекты. Для снижения нагрузки есть Lite. Графику рисует браузер. Если WebGL или данные карты недоступны, тренировка продолжается в 2D.
- **Управление:** увеличены кнопки карты и камер, на узком экране они выстраиваются слева в столбец. Движение стало плавнее в 2D и 3D.
- **Первая установка:** исправлены недоступные профили и бесконечная загрузка истории и прогресса на новой плате. Прошивка создаёт архив, только если проверила весь раздел и он полностью пуст. При ошибке хранилища интерфейс сообщает о ней, а существующие данные не стираются.
- **Графика и движение:** разрешение рендера, сглаживание, текстуры и эффекты собраны в одной панели. Окружение подгружается плавнее, растительность зависит от региона, исправлено мерцание окон и крыш. Карта и бегун используют скорость, передаваемую на Nextion и по FTMS, даже без датчика полотна. На iPad индикатор FPS перенесён под кнопку «Графика».
- **Штатный STOP:** сначала отправляется команда торможения полотна, затем начинается возврат наклона к нулю. Датчик FC-33 для этой последовательности не обязателен. Пауза и аварийная остановка не изменены.
- **PSA15H-0200:** возвращён коэффициент команды SETSPD (по умолчанию 1,0). Программный диапазон NS3 — 10–1000, заводское значение — 20. Верхняя граница не означает, что плата и двигатель поддерживают такое значение.

## 1.0.0-beta.18

### English

- **Interface:** redesigned the workout screens, charts and dialogs for desktops, tablets and phones. Larger touch controls and improved portrait and landscape layouts.
- **Training:** improved quick start, heart-rate workouts, HIIT and fartlek. Fixed phase labels and countdowns during warm-up, training and cool-down.
- **Routes:** added a full-screen running map with an adaptive camera, incline indicators and a full-screen route editor. Improved manual speed and heart-rate zone selection.
- **Route progress:** resuming a paused route no longer takes you back to the start. Warm-up distance no longer advances the route.
- **Profiles:** age is calculated from date of birth. Each profile can remember a heart-rate monitor, and multiple profiles can share one monitor.
- **History and progress:** redesigned workout details, splits, heart-rate zones, calendar and goals. Added full-screen maps for saved workouts and fixed month navigation.
- **Workout archive:** an empty CSV left by an interrupted recording no longer blocks new recordings after reboot. History and progress skip entries without a summary and load the remaining workouts. Original files are preserved.
- **FC-33 speed sensor:** an illustrated setup now uses measured drive dimensions and the encoder slot count. The old percentage correction no longer applies. Check your measurements after updating if you used a correction other than 100%.
- **Connectivity:** improved recovery after a lost web connection and handling of additional Bluetooth connections during workouts.
- **PWA:** fixed local icon loading and separated standard and maskable icons for Chrome on Android and Windows.
- **Custom builds:** select the board pinout, console module and display independently. Custom pinouts and builds without the console module skip the official firmware update feed.
- **YPOO YP-M2352 (experimental):** enable the original console under Settings → Consoles, then reboot. Adds start/stop, speed and incline sync, a live console dashboard with input diagnostics and safety-key alerts. Removing the key or losing the link requests a pause. Disabled by default. Tested in simulation only; keep the independent hardware cutoff.

### Русский

- **Интерфейс:** переработаны экраны тренировок, графики и диалоги для компьютеров, планшетов и телефонов. Кнопки стали крупнее, улучшена вёрстка в обеих ориентациях.
- **Тренировки:** обновлены быстрый старт, пульсовые программы, HIIT и фартлек. Исправлено отображение этапов и обратного отсчёта при разминке, основной тренировке и заминке.
- **Маршруты:** добавлены полноэкранная карта во время бега, адаптивная камера, индикация наклона и полноэкранный редактор. Улучшен выбор ручной скорости и пульсовой зоны.
- **Прохождение маршрута:** после паузы бег продолжается с прежней точки. Дистанция разминки не сдвигает бегуна по маршруту.
- **Профили:** возраст рассчитывается по дате рождения. За каждым профилем можно закрепить пульсометр, в том числе один на нескольких пользователей.
- **История и прогресс:** обновлены отчёты, отрезки, пульсовые зоны, календарь и цели. Добавлены полноэкранные карты завершённых тренировок, исправлена навигация по месяцам.
- **Архив тренировок:** пустой CSV после прерванной записи больше не мешает записывать новые тренировки после перезагрузки. История и прогресс пропускают записи без сводки и загружают остальные тренировки. Исходные файлы сохраняются.
- **Датчик скорости FC-33:** настройка по схеме с размерами деталей привода и числом прорезей диска. Процентная поправка больше не применяется. Если она отличалась от 100 %, после обновления проверьте размеры.
- **Подключение:** улучшены восстановление связи с веб-интерфейсом и обработка дополнительных Bluetooth-подключений во время тренировки.
- **PWA:** исправлена загрузка локальных иконок. Для Chrome на Android и Windows разделены обычные и адаптивные иконки.
- **Самостоятельная сборка:** распиновка платы, модуль консоли и дисплей выбираются независимо. Для своей распиновки и сборок без модуля консоли публичный канал обновлений отключён.
- **YPOO YP-M2352 (экспериментально):** штатная консоль включается в «Настройки → Консоли» после перезагрузки. Добавлены старт и остановка, синхронизация скорости и наклона, панель состояния с открытой диагностикой сигналов и предупреждения о ключе. При снятии ключа или потере связи подаётся команда паузы. По умолчанию выключено. Проверено только на имитаторе; независимую аппаратную защиту необходимо сохранить.

## 1.0.0-beta.17 (display 1.0.5)

- Ship seven offline web UI languages: Russian, English, Japanese, Simplified Chinese, Brazilian Portuguese, Vietnamese and Spanish.
- Make the training dashboard responsive: compact RunFree icon, right-aligned status panel on tablets, and Start beside the settings with a full-width chart on narrow screens.

- Make RunFree respond to fresh position samples, with a configurable delay before acceleration and quick braking after two rear-zone readings.
- Use one compact belt diagram for RunFree settings and calibration. RunFree now uses one configured speed step in either direction, without separate double-step zones.
- Guide belt calibration from the web interface on both builds, with board-driven front/rear countdowns, confirmed results and cancellation without applying partial measurements.
- Check for Nextion display updates at most every six hours automatically and only when the belt is stopped. Skip display checks on headless builds and show GitHub check failures separately from device diagnostics.

## 1.0.0-beta.16 (display 1.0.5)

- Expand Progress with per-profile goals, five analytics cards and daily suggestions that account for recovery. Display distance to one decimal place and active time in whole minutes.
- Keep confirmed Progress cards visible and refresh on opening, profile changes and workout completion instead of periodic polling.
- Save goals and achievement ledgers on the treadmill. Award 23 milestones from saved workouts without an open browser; deleting old workouts does not remove earned badges.

- Clear stale heart rate and zone colors on the Nextion workout page when the monitor is disconnected, including when returning from another page.

## 1.0.0-beta.15 (display 1.0.5)

- Enable one-click GitHub updates for no-display builds via a separate OTA manifest. Existing Nextion builds keep their original update feed.

## 1.0.0-beta.14 (display 1.0.5)

- Fix FTMS discovery after power-on with ESPHome 2026.11.0. The local BLE server now explicitly requests advertising when it starts, so discovery does not depend on connecting a heart-rate monitor first.

## 1.0.0-beta.13 (display 1.0.5)

- Make the Nextion display optional at build time (`display_mode: "1"` for Nextion, `"0"` without a display). The no-display build omits the Nextion driver and its UART; the web UI and FTMS remain available. Mode `"2"` is reserved for LVGL.
- Offer both builds in the USB web installer. The built-in GitHub OTA feed still serves Nextion only.

## 1.0.0-beta.12 (display 1.0.5)

- Use the built-in Nextion driver in ESPHome 2026.11.0 instead of the local override. Keep `tft_upload_http_buffer_size_tx: 1024` for GitHub TFT redirects (ESPHome #21435) and retain the separate BLE override for FTMS/Zwift.

- Switch from the external VL53L1X driver to the built-in component in ESPHome 2026.11.0. Preserve millimetres for `My Raw Distance` and centimetres for `My Distance`. Verified on the treadmill: Nextion showed 50 cm at a measured distance of 50 cm, and RunFree worked in a separate hands-on test.

- Add a maintenance card with an on-device odometer shared by all profiles and a configurable belt lubrication reminder.

- Preserve diagnostics text selection across periodic updates and new journal events; retain stable event rows and defer changes to selected text until selection collapses.

- Fix empty HIIT/fartlek forecasts and restore workout summaries and heart-rate zones when returning to History. Improve contrast in the fitness chart and open the annual consistency calendar at the latest weeks.

## 1.0.0-beta.11 (display 1.0.5)

- Align motor-board service values in fixed input/unit columns; keep acknowledgements below the fields.
- Integrate approved variant E header: shared compact status/profile/clock/language enclosure, cohesive icons and separators, retaining responsive navigation, profile menu behavior and motor-temperature warnings.

## 1.0.0-beta.10 (display 1.0.5)

- Recorder bulk-summary pages return at most two records (requested limit remains an upper bound), preserving the cursor and summary data. Live read-only checks found 13,213-byte responses stalled after 1,327/2,767 bytes; one/two-record responses completed in 0.17/0.31 seconds. This is a bounded-payload mitigation, not a proven TCP/root-cause fix; device verification remains separate.

- History startup waits for an applied profile, independently of control freshness/lock state. Partial refreshes retain known cards and metadata until complete reconciliation; unchanged-list cache metadata is no longer cleared prematurely.

- History detail stays coherent after user switches: cached list publication is awaited, opened records retain their summary/zone snapshot, and delayed personal route loading hydrates the already-open map/title without another click. Summary rendering keys include profile epoch and actual metadata/zone values.

- Nextion HIIT/fartlek pages retain five-row pagination and show personal presets followed by `Стандарт · …`; all six standards are generated from the canonical web definitions, never seeded into personal files. Selection also applies stored warm-up/cool-down modes and rejects stale kind/revision/profile snapshots.
- History requests opt-in descending pagination: recent matching cards and graph load before older pages. Unchanged archives use a cheap boot/latest/revision status token instead of rescanning sparse IDs every 15 seconds; legacy assignment and complete Progress pagination remain available. Older firmware falls back to ascending pagination without auto-opening an oldest partial record.

- Recorder bulk summaries now accept trailing JSON whitespace (including the newline written by recovered records), avoiding unnecessary per-record fallback requests.
- History loading: publish available summaries while paging, open the newest matching workout before unrelated summary reads, revalidate lists after profile changes/stop and periodically in History, discard stale responses, and retry busy/unavailable archives without caching errors as empty. Empty state requires completed pagination/metadata and a ready profile; bulk metadata replaces stale browser ownership hints.

- “My routes” (imports, custom routes and saved Zwift copies) are profile-owned on Web and Nextion; built-ins/public Zwift stay shared. Legacy board JSON/ACT files migrate together to the original default user with byte-preserving backups. Pinned-owner APIs and browser epochs reject stale reads/writes; favorites are personal, calibration/catalog/view preferences remain shared. Switching user while stopped clears the previous Custom route slot; running-profile lock is unchanged.

- Global persistent user profiles: selector, CRUD, pending/applied acknowledgment and boot/revision conflict checks. Profile editor separates name/age/sex/weight from HR settings, with confirmed activation before editing another user's zones.
- Profile UI: built-in sex-based SVG avatars, active-user badge, compact deduplicated header selector, localized age/weight text, equal-size Add card and stable keyed cards/menu preserving selection, hover and first-click editing during polling.
- Completed workouts freeze applied profile ID/name at start. History and Progress use the selected user's records; unknown/unassigned records are excluded from personal analysis. Legacy assignment offers all/selected records with name/count confirmation, atomic metadata-only writes, readback without replaying ambiguous POSTs and an 8-second success-message timer. Recovery without owner metadata remains unassigned.
- Saved pulse/HIIT/fartlek presets and MCP programs are personal; built-ins remain shared. Durable legacy migration binds to p1 (fallback: first persistent profile), preserves original-file backups and retries safely. Browser-only localStorage migration is **not implemented**; originals remain for recovery. Owner-checked writes and stale Web/Nextion selection guards prevent cross-profile updates.
- Nextion main page displays the applied user in `tUser`; saved HIIT/fartlek selections reload and filter by owner. Latest existing display bindings are retained.
- MCP adds applied profile context and explicit pinned-owner history/program reads and writes; pagination continues across empty filtered pages, unknown/unassigned history is excluded, and profile mismatches fail instead of silently switching users. HTTP workout reads gain opt-in owner filtering while legacy UI/assignment reads stay compatible. Live snapshots expose their recorded owner, not the newly selected user.
- Source publication accompanies the existing beta.10 binaries. Published release tags are not moved; see the release notes for the exact source commit. Intermittent `/api/profiles` HTTP 500 remains under investigation; full hardware regression and post-power-loss owner recovery are not claimed.

- Web UI diagnostics redesigned with five responsive cards: internal free RAM and largest block, free PSRAM, Wi-Fi signal, uptime/reset reason, and file storage (free/used/total with a usage bar). File storage is the data partition, not the entire flash chip.
- Diagnostics now includes a browser-session memory chart (free RAM and largest block, up to 1200 observations), recent browser-local events, expandable technical details, and report copying. No historical chart is downloaded from the board; connections lost, reboots, and stale measurements break chart lines. Cached values are not presented as fresh readings.
- Diagnostics summary distinguishes waiting for fresh data, disconnected state, decreasing memory, and sustained low memory. Existing full event messages and report details are retained.
- Diagnostics layout refined for desktop/tablet/mobile: five cards in one row when the panel is wide enough, consistent text sizes, compact spacing, aligned card sections, outline icons, and readable chart time labels outside the scaling SVG. Russian and English labels are provided.
## Previously published documentation

- Wiring documentation: corrected the Nextion RX/TX connections in `docs/images/connection.png`.
- PCB documentation: replaced the future-development placeholder with a bilingual overview and a link to the published OSHWLab / EasyEDA project.

## 1.0.0-beta.9 (display 1.0.4)

- Motor speed factor (Settings → Motor board → Command format, entity `Motor Speed Factor`, 0.5–3.0, default 1.0): every speed command is multiplied by it, for another motor on the same board that runs at a fraction of the commanded speed; the speed corrector trims the rest. Board max speed (SPDMAX) can now be set up to 40 km/h so the board does not cap the multiplied command.

- Web UI is installable as an app (PWA): manifest, icons from the project logo (`web-ui/pwa/`, source `icon-source.png`), iOS home-screen tags and an install-only service worker without cache. iPhone/iPad: full screen over plain http; Android/desktop: install over your own HTTPS proxy.

## 1.0.0-beta.8 (display 1.0.4)

- Time zone is stored on the board: pick it in the web UI (Settings → Time zone); the browser computes the offset and DST rules and the board applies them, so the display clock and workout records use local time. Default until set: Asia/Yekaterinburg.
- Display: main page status bar (time, heart rate, heart icon) refreshes every 250 ms, so values appear right after opening the page.
- Display info page: ESPHome version shown without the config hash.
- Public build: Bluetooth is switched off during an upload from the ESPHome Dashboard (web server OTA), as in the private build; fewer stalled uploads (HTTP 408).
- Display TFT 1.0.4: new main and settings page design; Bluetooth list rows hidden on open.

## 1.0.0-beta.7 (display 1.0.3)

Firmware 1.0.0-beta.7 and display TFT 1.0.3 must be updated together: the main page button ids changed.

- Display: main page buttons renumbered for the new TFT (Quick start 3, HR Zone 4, HIIT 5, Map 6, Settings 7, Fartlek 8); Quick start from the display works again. The Fartlek tile is now `bfartlek`. Old page 11 (mode select) bindings removed.
- Web UI: the last known values are kept in the browser and shown at once on the next visit; header badges, motor temperature ("—°" until known) and the zone bar keep their place while live data arrives, so the page no longer jumps.
- Leak watch: the board tracks idle free internal RAM against a baseline taken after 1 h of uptime (history in PSRAM) and publishes "Memory Trend" (collecting / stable / decreasing) and "Memory Drop" (KB); the web UI Memory tile shows "stable · <uptime>" or "decreasing: −N KB", plus free PSRAM.
- Web UI diagnostics: "low memory" only when free memory stays low for over a minute (short dips during update checks or page loads are normal); "Firmware loop" and "Page" tiles removed from the summary (still in the copied report).
- Display: heart-rate monitor can be searched for and selected on the Nextion Bluetooth page (19): Search, 4 result rows (connected monitor first), status and current address. Bluetooth page fields renamed to tHr / tModel / tBatt; requires the matching TFT.
- Display: main page status bar shows time (`mainPage.tTime`), heart rate (`mainPage.tHr`) and heart icon state (`mainPage.pHr`); requires the matching TFT.
- Web UI: the "Form" card in Progress now explains what is missing (best matching speed/incline count out of 4) instead of showing the total workout count.

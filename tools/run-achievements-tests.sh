#!/bin/sh
set -eu
json_src=${1:?ArduinoJson 7.x src directory required}
root=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
work=$(mktemp -d /tmp/treadmill-achievements-host.XXXXXX)
mkdir -p "$work/stubs/freertos"
printf '#pragma once\n' > "$work/stubs/freertos/FreeRTOS.h"
printf '#pragma once\ninline void vTaskDelay(unsigned){}\n#define pdMS_TO_TICKS(x) (x)\n' > "$work/stubs/freertos/task.h"
g++ -std=c++17 -Wall -Wextra -Werror "$root/tools/achievements-core.test.cpp" -o "$work/core"
"$work/core"
g++ -std=c++20 -Wall -Wextra -Werror -Wno-misleading-indentation -I"$work/stubs" -I"$json_src" "$root/tools/achievements-adapter.test.cpp" -o "$work/adapter"
"$work/adapter"
printf 'Achievements tests passed (%s)\n' "$work"

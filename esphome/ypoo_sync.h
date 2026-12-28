#pragma once
// Makes the console follow the ESP's speed/incline by "pressing" its keys (PC817), closed loop:
// press, wait, compare with what the console sends back, correct. No ESPHome dependency.
#include <cstdint>

namespace ypoo {

enum class Key { NONE, SPEED_UP, SPEED_DOWN, INCLINE_UP, INCLINE_DOWN };

class KeySync {
 public:
  // Start values; both grow automatically (up to 150 / 300) when the console misses presses.
  static constexpr uint32_t KEY_START = 80, PERIOD_START = 160;
  static constexpr uint32_t QUIET_MS = 1200;   // console values ignored this long after our last press
  uint32_t key_ms() const { return key_; }
  // true while pressing AND shortly after: late console changes are ours, not the user's
  bool ignore_console(uint32_t now) const { return dirty_ || (pressed_ && now - last_ < QUIET_MS); }
  static constexpr uint32_t SETTLE_MS = 900;   // wait for the console before checking
  static constexpr int ROUNDS = 3;
  bool exact = false;                          // feedback is exact (D5), not the 1-wire code
  bool failed = false;                         // set when the console did not reach the target

  bool active() const { return dirty_; }
  void resync() { want_s_ = want_i_ = -1; }  // next step() compares and presses again
  void reset() { dirty_ = burst_ = false; want_s_ = want_i_ = model_s_ = model_i_ = -1; }
  // The ESP values came FROM the console: nothing to press.
  void accept(int speed, int incline) {
    want_s_ = clamp_(speed, 10, 188);
    want_i_ = clamp_(incline, 0, 15);
    dirty_ = burst_ = false;
    model_s_ = want_s_;
    model_i_ = want_i_;
  }

  // speed in 0.1 km/h, incline in %; have_* = values read back from the console (-1 = unknown).
  Key step(uint32_t now, int speed, int incline, int have_speed, int have_incline) {
    speed = clamp_(speed, 10, 188);
    incline = clamp_(incline, 0, 15);
    if (speed != want_s_ || incline != want_i_) {
      want_s_ = speed;
      want_i_ = incline;
      dirty_ = true;
      rounds_ = 0;
      best_ = 1000;
      failed = false;
    }
    if (!dirty_ || have_speed < 0 || have_incline < 0) return Key::NONE;
    if (pressed_ && now - last_ < period_) return Key::NONE;
    if (!burst_) {
      if (pressed_ && now - last_ < SETTLE_MS) return Key::NONE;
      // keep our own count if it matches the console's code (it knows 1.6 from 1.7)
      if (model_s_ < 0 || !same_(model_s_, have_speed)) model_s_ = have_speed;
      model_i_ = have_incline;
      from_s_ = have_speed;
      from_i_ = have_incline;
      burst_ = true;
    }
    // Console moving AWAY from the target = keys wired the wrong way round: stop pressing.
    if ((want_i_ > from_i_ && have_incline < from_i_ - 1) || (want_i_ < from_i_ && have_incline > from_i_ + 1) ||
        (want_s_ > from_s_ && have_speed < from_s_ - 2) || (want_s_ < from_s_ && have_speed > from_s_ + 2)) {
      dirty_ = burst_ = false;
      failed = true;
      return Key::NONE;
    }
    Key k = Key::NONE;
    if (model_s_ < want_s_) { model_s_++; k = Key::SPEED_UP; }
    else if (model_s_ > want_s_) { model_s_--; k = Key::SPEED_DOWN; }
    else if (model_i_ < want_i_) { model_i_++; k = Key::INCLINE_UP; }
    else if (model_i_ > want_i_) { model_i_--; k = Key::INCLINE_DOWN; }
    if (k != Key::NONE) {
      last_ = now;
      pressed_ = true;
      return k;
    }
    // all presses sent: check after the console had time to report
    if (pressed_ && now - last_ < SETTLE_MS) return Key::NONE;
    burst_ = false;
    if (same_(have_speed, want_s_) && have_incline == want_i_) {
      dirty_ = false;
    } else {
      model_s_ = have_speed;
      // presses were lost: press longer and slower
      if (key_ < 150) { key_ += 35; period_ += 70; }
      const int ds = want_s_ - have_speed, di = want_i_ - have_incline;
      const int dist = (ds < 0 ? -ds : ds) + (di < 0 ? -di : di);
      if (dist < best_) { best_ = dist; rounds_ = 0; }  // only give up when nothing improves
      if (++rounds_ > ROUNDS) { dirty_ = false; failed = true; }
    }
    return Key::NONE;
  }

 private:
  uint32_t last_ = 0, key_ = KEY_START, period_ = PERIOD_START;
  int best_ = 1000, from_s_ = 0, from_i_ = 0;
  bool dirty_ = false, burst_ = false, pressed_ = false;
  int want_s_ = -1, want_i_ = -1, model_s_ = -1, model_i_ = -1, rounds_ = 0;
  bool same_(int a, int b) const { return exact ? a == b : code_(a) == code_(b); }
  static int code_(int tenths) { return tenths * 7 / 8; }
  static int clamp_(int v, int lo, int hi) { return v < lo ? lo : v > hi ? hi : v; }
};


}  // namespace ypoo

#pragma once

#include <algorithm>
#include <cmath>
#include <cstdint>

namespace fc33_calibration {

// M1: motor encoder, one rising edge per slot. Diameters in tenths of a mm.
// A single preference holds all four fields; zero means not configured.
struct Mechanics {
  unsigned driven, slots, motor, roller;
  uint64_t pack() const {
    return (uint64_t(driven)<<48) | (uint64_t(slots)<<32) | (uint64_t(motor)<<16) | roller;
  }
  static Mechanics unpack(uint64_t bits) {
    return {unsigned(bits>>48), unsigned(bits>>32)&65535u, unsigned(bits>>16)&65535u, unsigned(bits)&65535u};
  }
  bool valid() const {
    return driven>=100 && driven<=5000 && motor>=50 && motor<=3000 && driven>=motor &&
           roller>=150 && roller<=3000 && slots>=1 && slots<=1000;
  }
  double scale() const {
    return valid() ? 3.141592653589793 * roller * motor / (10.0 * driven * slots) : NAN;
  }
  double speed(double per_minute) const {
    return per_minute * scale() * 0.00006;
  }
};
// g <new fields> <expected fields>; reject stale edits and noncanonical numbers.
inline bool edit_mechanics(const char *p, uint64_t &bits) {
  if (!p || *p++!='g') return false;
  unsigned v[8]{};
  for (auto &n:v) {
    if (*p++!=' ' || *p<'0' || *p>'9') return false;
    if (*p=='0' && p[1]>='0' && p[1]<='9') return false;
    while (*p>='0' && *p<='9') {n=n*10+unsigned(*p++-'0'); if(n>5000) return false;}
  }
  const Mechanics next{v[0],v[1],v[2],v[3]}, before{v[4],v[5],v[6],v[7]};
  if (*p || before.pack()!=bits || !next.valid()) return false;
  bits=next.pack();return true;
}

// First release uses the normal manual run; it cannot override any mode or
// protection. Speeds are passed as integer tenths of a km/h.
enum class QuickStart { allowed, busy, incompatible, presence, speed };
class RunLease {
 public:
  void open(uint32_t now) { started_ = seen_ = now; active_ = true; }
  void close() { active_ = false; }
  bool active() const { return active_; }
  bool expired(uint32_t now) const {
    return active_ && (now - seen_ >= 4000 || now - started_ >= 180000);
  }
  bool renew(uint32_t now) {
    if (!active_ || expired(now)) return false;
    seen_ = now;
    return true;
  }
 private:
  uint32_t started_ = 0, seen_ = 0;
  bool active_ = false;
};
inline QuickStart check_quick_start(int tenths, double board_min, double board_max,
                                    bool busy, bool incompatible, bool presence_required) {
  if (busy) return QuickStart::busy;
  if (presence_required) return QuickStart::presence;
  if (incompatible) return QuickStart::incompatible;
  const double kph = tenths / 10.0;
  constexpr double float_tolerance = 1e-6;
  if (!std::isfinite(board_min) || !std::isfinite(board_max) || board_min > board_max ||
      tenths < 6 || tenths > 20 || kph + float_tolerance < board_min ||
      kph - float_tolerance > board_max)
    return QuickStart::speed;
  return QuickStart::allowed;
}

}  // namespace fc33_calibration

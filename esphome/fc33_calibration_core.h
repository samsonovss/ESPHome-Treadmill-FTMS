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

// The original M1 preference is never repacked. H1 stores the sensor choice
// and the front roller measurements in a separate, single preference.
namespace belt_sensor {
struct Hall {
  bool active;
  unsigned pulses, roller;  // rising edges per shaft revolution, roller in 0.1 mm
  uint32_t pack() const { return (uint32_t(active)<<24) | (pulses<<16) | roller; }
  static Hall unpack(uint32_t v) { return {bool(v>>24), (v>>16)&255u, v&65535u}; }
  bool valid() const { return pulses>=1 && pulses<=16 && roller>=150 && roller<=3000; }
  double mm() const { return valid()?3.141592653589793*roller/(10.0*pulses):NAN; }
};
// h <ppr> <diameter> <expected mode> <expected ppr> <expected diameter>
// f uses the existing geometry CAS while switching back to FC-33.
inline bool edit(const char *p,uint64_t &fc,uint32_t &bits) {
  if(!p||!*p)return false;
  Hall old=Hall::unpack(bits);
  if(*p=='g'||*p=='f') {
    if(old.active!=(*p=='f'))return false;
    if(*p=='f' && !p[1]) { old.active=false;bits=old.pack();return true; }
    char cmd[49]{};unsigned i=0;
    while(p[i]){if(i>=48)return false;cmd[i]=p[i];++i;}
    cmd[0]='g';
    if(!fc33_calibration::edit_mechanics(cmd,fc))return false;
    old.active=false;bits=old.pack();return true;
  }
  if(*p++!='h')return false;
  unsigned v[5]{};
  for(auto &n:v){
    if(*p++!=' '||*p<'0'||*p>'9'||(*p=='0'&&p[1]>='0'&&p[1]<='9'))return false;
    while(*p>='0'&&*p<='9'){n=n*10+unsigned(*p++-'0');if(n>3000)return false;}
  }
  const Hall next{true,v[0],v[1]};
  if(*p||!next.valid()||v[2]!=unsigned(old.active)||v[3]!=old.pulses||v[4]!=old.roller)return false;
  bits=next.pack();return true;
}
struct Reading { double speed; bool moving; };
struct Period {
  int64_t last=-1;
  uint32_t dt=0,prev=0,minimum=1,limit=0;
  void reset(Hall h){
    last=-1;dt=prev=0;
    // Generous acquisition window down to 0.3 km/h; reject bounce above
    // 45 km/h. A fixed quarter-second bin cannot resolve a single magnet.
    minimum=h.valid()?uint32_t(h.mm()*80):1;
    limit=h.valid()?uint32_t(h.mm()*12000+50000):0;
  }
  inline __attribute__((always_inline)) uint32_t timeout() const {
    if(!dt)return limit;
    const uint32_t span=dt+dt/2+50000;
    return span<350000?350000:span;
  }
  inline __attribute__((always_inline)) void edge(int64_t now){
    const int64_t gap=now-last;
    if(last>=0 && gap<minimum)return;
    if(last<0 || gap>timeout()){dt=prev=0;}
    else {prev=dt;dt=uint32_t(gap);}
    last=now;
  }
  Reading read(Hall h,int64_t now) const {
    if(!h.valid())return {NAN,false};
    if(last<0 || now-last>timeout())return {0,false};
    if(!dt)return {NAN,true}; // first edge proves motion but not speed
    const double us=(h.pulses==2 && prev)?(double(prev)+dt)*.5:dt;
    return {h.mm()*3600.0/us,true};
  }
};
}  // namespace belt_sensor

#ifdef USE_ESP32
#include "driver/gpio.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
namespace belt_sensor {
// PCNT remains the sole owner of the input configuration and pull-up. Only
// listen for timestamps in Hall mode, never reconfigure the pin or PCNT.
static portMUX_TYPE mux=portMUX_INITIALIZER_UNLOCKED;
static Period meter;
static bool attached=false;
static void IRAM_ATTR edge_isr(void *) {
  portENTER_CRITICAL_ISR(&mux);
  meter.edge(esp_timer_get_time());
  portEXIT_CRITICAL_ISR(&mux);
}
inline bool select_input(int pin,Hall h){
  const auto gpio=static_cast<gpio_num_t>(pin);
  if(h.active && !h.valid())return false;
  if(!h.active && attached){
    if(gpio_isr_handler_remove(gpio)!=ESP_OK)return false;
    attached=false;
  }
  Period fresh;fresh.reset(h);
  portENTER_CRITICAL(&mux);meter=fresh;portEXIT_CRITICAL(&mux);
  if(h.active && !attached){
    // The existing GPIO buttons install ESPHome's shared ISR service at
    // setup. As with the console, add only this handler; fail closed if absent.
    if(gpio_set_intr_type(gpio,GPIO_INTR_POSEDGE)!=ESP_OK ||
       gpio_isr_handler_add(gpio,edge_isr,nullptr)!=ESP_OK)return false;
    attached=true;
  }
  return true;
}
inline Reading measure(Hall h){
  if(!attached)return {NAN,false};
  portENTER_CRITICAL(&mux);const Period snapshot=meter;portEXIT_CRITICAL(&mux);
  return snapshot.read(h,esp_timer_get_time());
}
}  // namespace belt_sensor
#endif

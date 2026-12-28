#pragma once
#include <cstdint>
#include <cstddef>
#if __has_include("packages/ypoo_protocol.h")
#include "packages/ypoo_protocol.h"
#else
#include "ypoo_protocol.h"  // ESPHome copies individual includes to src/
#endif

// YP-M2352. Input state machine. Frame formats from the owner's console module v23.
// This supplement must never replace a hardwired motor cutout.
namespace ypoo {
enum class Profile : uint8_t { Off, Key, Console };
enum class Status : uint8_t { Off, KeyOpen, Checking, Safety, Lost, Ready, Pending, Active, Unarmed };
class Guard {
 public:
  explicit Guard(Profile p, uint32_t deadline=3000) : mode_(p), deadline_(deadline) {}
  void sample(uint32_t now, bool high) {
    if (mode_ == Profile::Off) return;
    if (!high) { high_ = false; trip(Status::KeyOpen); return; }
    if (!high_ || now - sampled_ >= 100) {
      high_ = true; sampled_ = now; trip(Status::Checking);
    }
    sampled_ = now;
    expire(now);
    if (now - since_ >= 500) stable_ = true;
  }
  // Feed a complete GPIO4 pulse train; ignore any final idle gap.
  bool pulses(uint32_t now, const int32_t *p, std::size_t n) {
    uint32_t word;
    return mode_==Profile::Console && protocol::pulses(p,n,word) && wire(now,word);
  }
  bool wire(uint32_t now, uint32_t word) {
    if (mode_ != Profile::Console) return false;
    expire(now);
    if (word == protocol::safety) { trip(Status::Safety); return true; }
    if (!stable_) return false;
    const bool stop = word == protocol::stop;
    if (!stop) {
      const int code=protocol::speed_code(word);
      if (code<0) return false;
      if (code<8 || code>164) { trip(Status::Unarmed); return false; }
    }
    observe(now,wire_,stop); return true;
  }
  // Complete D5 packet, including delimiters. Unknown packets never refresh liveness.
  bool packet(uint32_t now, const uint8_t *p, std::size_t n) {
    if (mode_!=Profile::Console || !protocol::valid(p,n)) return false;
    expire(now);
    if (p[2]==1 && p[3]==1) { trip(Status::Safety); return true; }
    if (!stable_) return false;
    // Short D5 state 02 is countdown, not confirmation of motion. Only an
    // existing explicit request can enter it. Repeats never extend its deadline.
    if (p[2]==1 && p[3]==2) {
      if (!active_ || wire_.running || d5_.running) { trip(Status::Unarmed); return false; }
      countdown_=true;
      d5_.at=now;
      d5_.stops=0;
      return true;
    }
    if (p[2]==1) { trip(Status::Unarmed); return false; }
    if (p[2]!=15) return false;
    // A return to idle after countdown cancels the request even if neither
    // channel has reported motion yet. Delayed RUN packets cannot revive it.
    if (countdown_ && p[3]==0) { trip(Status::Unarmed); return true; }
    if (p[3]==0 && p[7]==0) { observe(now,d5_,true); return true; }
    if (p[3]!=4 || p[7]<10 || p[7]>188 || p[8]>15) { trip(Status::Unarmed); return false; }
    observe(now,d5_,false); return true;
  }
  Status status(uint32_t now) {
    if (mode_==Profile::Off) return Status::Off;
    expire(now);
    if (!high_) return Status::KeyOpen;
    if (!stable_) return reason_;
    if (mode_==Profile::Key) return active_ ? Status::Active : Status::Ready;
    if (mode_!=Profile::Console) return Status::Unarmed;
    if (active_) return wire_.running && d5_.running ? Status::Active : Status::Pending;
    if (wire_.stops>=3 && d5_.stops>=3) return Status::Ready;
    return reason_;
  }
  // Only for a NEW explicit user action while stationary. Never call from telemetry.
  bool begin(uint32_t now, bool stopped) {
    if (!stopped || status(now)!=Status::Ready) return false;
    active_=true; started_=now; return true;
  }
  void end() { trip(Status::Checking); }
 private:
  struct Line { uint32_t at=0; unsigned stops=0; bool running=false; } wire_, d5_;
  Profile mode_;
  uint32_t deadline_;
  Status reason_=Status::Checking;
  uint32_t sampled_=0, since_=0, started_=0;
  bool high_=false, stable_=false, active_=false, countdown_=false;
  void trip(Status s) {
    countdown_=active_=stable_=false; reason_=s; wire_={}; d5_={};
    since_=sampled_;
  }
  void expire(uint32_t now) {
    if (high_ && now-sampled_>=100) { high_=false; trip(Status::Lost); return; }
    if (mode_!=Profile::Console) return;
    if (((wire_.stops || wire_.running) && now-wire_.at>=2000) ||
        ((countdown_ || d5_.stops || d5_.running) && now-d5_.at>=1000) ||
        (active_ && (!wire_.running || !d5_.running) && now-started_>=deadline_)) trip(Status::Lost);
  }
  void observe(uint32_t now, Line &l, bool stop) {
    if ((!stop && !active_) || (stop && active_ && (wire_.running || d5_.running))) {
      trip(Status::Unarmed); return;
    }
    l.at=now; l.running=!stop;
    if (!stop) l.stops=0;
    else if (l.stops<3) ++l.stops;
  }
};
}

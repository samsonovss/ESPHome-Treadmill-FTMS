#pragma once
#include <cstddef>
#include <cstdint>

// YP-M2352 wire format, based on the owner's v23 observations. No device I/O.
namespace ypoo::protocol {
inline bool pulses(const int32_t *p, std::size_t n, uint32_t &word) {
  if (!p || (n != 33 && n != 34)) return false;
  if (n == 34 && p[33] > -5000 && p[33] < 5000) return false;
  word=0;
  for (unsigned i=0;i<33;++i) {
    const int64_t d=i%2 ? -int64_t(p[i]) : int64_t(p[i]);
    const bool one=d>=1800 && d<=3200;
    if (!one && (!i || d<450 || d>1500)) return false;
    word=(word<<1) | unsigned(one);
  }
  return true;
}
constexpr uint32_t stop=0x99959669u, safety=0x66A55555u;
// -1: not a speed frame. Speed codes are not exact km/h; use D5 for that.
inline int speed_code(uint32_t word) {
  if ((word>>16)!=0x9996) return -1;
  int code=0;
  for(int i=14;i>=0;i-=2) {
    int pair=(word>>i)&3;
    if (pair!=1 && pair!=2) return -1;
    code=2*code+(pair-1);
  }
  return code;
}
inline bool valid(const uint8_t *p, std::size_t n) {
  if (!p || n<6 || n>46 || p[0]!=0xf0 || p[1]!=2 || n!=std::size_t(p[2])+6 || p[n-1]!=0xf1) return false;
  uint8_t sum=0;
  for(std::size_t i=1;i<n-2;++i) sum+=p[i];
  return sum==p[n-2];
}
// Feed D5 bytes in order. Discard partial data after a gap or profile change.
class Reader {
 public:
  void clear() { used_=0; }
  template<class Sink> void push(uint32_t now,uint8_t byte,Sink &&sink) {
    if (used_ && now-last_>=100) clear();
    last_=now;
    data_[used_++]=byte;
    while (used_) {
      if (data_[0]==0xf0 && (used_<2 || data_[1]==2) && (used_<3 || data_[2]<=40)) {
        if (used_<3) return;
        const std::size_t len=data_[2]+6;
        if (used_<len) return;
        if (valid(data_,len)) { sink(data_,len); discard(len); continue; }
      }
      discard(1);
    }
  }
 private:
  void discard(std::size_t n) {
    for(std::size_t i=n;i<used_;++i) data_[i-n]=data_[i];
    used_-=n;
  }
  uint32_t last_=0;
  std::size_t used_=0;
  uint8_t data_[46]={};
};
}

#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <ctime>

namespace treadmill_achievements {
inline constexpr int distance_badges[]{5,25,50,100,250,500,1000};
inline constexpr int time_badges[]{30,120,600,1500,3000,6000,15000};
inline constexpr int week_badges[]{2,4,8,16,26,52};
inline constexpr const char *goal_badges[]{"goals-day","goals-week","goals-month"};
inline constexpr int goal_maxima[]{30000,210000,930000,1440,10080};
// One bit per local week. The recorder ISO timestamp parser accepts 2000–2200.
inline constexpr int first_week=1565, week_count=10500;
inline constexpr uint64_t scale=1000000; // same six decimals as recorder summary
struct Goals { std::array<uint32_t,5> target{}; }; // zero = disabled
struct Calendar { int day=0,week=0,month=0; };
inline int civil_day(int y,int m,int d) {
  y-=m<=2;const int era=y/400;const unsigned yo=unsigned(y-era*400);
  const unsigned doy=(153*(m+(m>2?-3:9))+2)/5+d-1;
  return era*146097+int(yo*365+yo/4-yo/100+doy)-719468;
}
inline Calendar calendar(int64_t epoch) {
  if(epoch<=0)return {};
  const time_t t=static_cast<time_t>(epoch);tm local{};
  if(!localtime_r(&t,&local)||local.tm_year<99||local.tm_year>301)return {};
  const int day=civil_day(local.tm_year+1900,local.tm_mon+1,local.tm_mday);
  return {day,(day+3)/7,local.tm_year*12+local.tm_mon+1};
}
inline uint64_t units(double x) {
  return std::isfinite(x)&&x>0&&x<1000000000.0?uint64_t(std::llround(x*scale)):0;
}
struct Workout {
  uint64_t km=0,sec=0,stamp=1; // epoch ms; 1 = no reliable award date
  Calendar date{};
  Goals goals{};
};
struct Bucket { uint64_t km=0,sec=0; int32_t key=0; uint32_t reserved=0; };
// Fixed-size, versioned device-local snapshot. No raw archive or per-workout data.
struct Ledger {
  uint32_t version=1, cursor=0;
  uint64_t km=0, sec=0;
  uint32_t weeks=0, reserved=0;
  std::array<uint64_t,23> earned{};
  std::array<Bucket,3> periods{};
  std::array<uint8_t,(week_count+7)/8> active_weeks{};
};
inline bool active(const Ledger &s,int i) {
  return i>=0&&i<week_count&&(s.active_weeks[i/8]&(1u<<(i%8)));
}
inline void apply(Ledger &s,const Workout &w) {
  auto award=[&](unsigned i,bool crossed){if(crossed&&!s.earned[i])s.earned[i]=w.stamp;};
  s.km+=w.km;s.sec+=w.sec;
  for(unsigned i=0;i<7;++i){
    award(i,s.km>=uint64_t(distance_badges[i])*scale);
    award(7+i,s.sec>=uint64_t(time_badges[i])*60*scale);
  }
  if(!w.date.day)return;
  const int bit=w.date.week-first_week;
  if(w.sec>=60*scale&&bit>=0&&bit<week_count&&!active(s,bit)){
    s.active_weeks[bit/8]|=1u<<(bit%8);
    int lo=bit,hi=bit;
    while(active(s,lo-1))--lo;
    while(active(s,hi+1))++hi;
    s.weeks=std::max(s.weeks,uint32_t(hi-lo+1));
    for(unsigned i=0;i<6;++i)award(14+i,s.weeks>=uint32_t(week_badges[i]));
  }
  const int keys[]{w.date.day,w.date.week,w.date.month};
  for(unsigned i=0;i<3;++i){
    auto &p=s.periods[i];
    if(keys[i]<p.key)continue; // do not move the active period backwards on a clock correction
    if(keys[i]>p.key)p=Bucket{0,0,keys[i],0};
    const auto d=uint64_t(w.goals.target[i])*1000; // metres -> millionths of km
    const auto t=i<2?uint64_t(w.goals.target[i+3])*60*scale:0;
    award(20+i,(d&&p.km<d&&p.km+w.km>=d)||(t&&p.sec<t&&p.sec+w.sec>=t));
    p.km+=w.km;p.sec+=w.sec;
  }
}
}

#include "../esphome/achievements_core.h"
#include <cassert>
#include <cstdlib>
using namespace treadmill_achievements;
int main(){
  setenv("TZ","YEKT-5",1);tzset();
  // Sunday -> Monday locally (while still Sunday UTC).
  const auto sun=calendar(1768140000),mon=calendar(1768161600);
  assert(sun.week+1==mon.week&&sun.day+1==mon.day);
  Ledger state{},other{};
  Goals g;g.target={3000,7000,8000,30,60};
  const auto train=[&](double km,double sec,Calendar d,uint64_t stamp,Goals goals={}){
    apply(state,{units(km),units(sec),stamp,d,goals});
  };
  train(2,59,sun,1000); // too short for streak; no legacy goal awards
  train(1,1200,sun,2000,g);
  assert(state.earned[20]==2000&&state.weeks==1&&state.earned[14]==0);
  train(2,600,sun,3000,g); // not a second week
  assert(state.earned[0]==3000&&state.earned[7]==3000&&state.weeks==1);
  train(2,900,mon,4000,g);
  assert(state.earned[14]==4000&&state.weeks==2&&state.earned[21]==0);
  g.target[1]=1000; // lowered below existing totals: another workout is not a crossing
  train(1,100,mon,5000,g);
  assert(state.earned[21]==0&&state.earned[22]==5000&&state.earned[20]==2000);
  assert(other.km==0&&other.earned[0]==0);
  train(1,60,{mon.day+14,mon.week+2,mon.month},6000);
  assert(state.weeks==2);
  train(1,60,{mon.day+7,mon.week+1,mon.month},7000); // out-of-order week bridges the gap
  assert(state.weeks==4&&state.earned[15]==7000);
  train(46,1000,{},1,g); // unknown wall time counts lifetime only
  assert(state.earned[2]==1&&state.weeks==4);
}

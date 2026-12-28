#include <initializer_list>
#include "../esphome/ypoo_guard.h"
#include <cassert>
using namespace ypoo;
constexpr uint32_t STOP=0x99959669u, RUN=0x99965595u;
bool d5(Guard &g,uint32_t t,int state,bool corrupt=false) {
 uint8_t p[21]={0xf0,2,15,uint8_t(state),0,0,0,uint8_t(state==4?10:0),0};
 p[20]=0xf1; for(int i=1;i<19;++i)p[19]+=p[i];p[19]^=corrupt;
 return g.packet(t,p,sizeof p);
}
void ready(Guard &g,uint32_t t) {
 for(unsigned i=0;i<=700;i+=50){g.sample(t+i,true);if(i>=500 && i%100==0){assert(g.wire(t+i,STOP));assert(d5(g,t+i,0));}}
 assert(g.status(t+700)==Status::Ready);
}
int main(){
 Guard off(Profile::Off);off.sample(0,false);assert(!off.wire(0,0x66A55555u));assert(off.status(1)==Status::Off);
 Guard key(Profile::Key);for(int i=0;i<=500;i+=50)key.sample(i,true);
 assert(key.begin(500,true));key.sample(510,false);assert(key.status(510)==Status::KeyOpen);
 for(int i=520;i<=1020;i+=50)key.sample(i,true);
 assert(key.status(1020)==Status::Ready);assert(key.status(1120)!=Status::Active);
 for(uint32_t base: {0u,0xffffff00u}){
  Guard g(Profile::Console);ready(g,base);auto t=base+700;
  assert(!g.begin(t,false));assert(g.begin(t,true));assert(g.wire(t,RUN));assert(d5(g,t,4));assert(g.status(t)==Status::Active);
  for(int i=50;i<=1000;i+=50){g.sample(t+i,true);g.wire(t+i,RUN);assert(!d5(g,t+i,4,true));}
  assert(g.status(t+1000)!=Status::Active);
  for(int i=1050;i<=2000;i+=50){g.sample(t+i,true);g.wire(t+i,RUN);d5(g,t+i,4);assert(!g.begin(t+i,true));}
 }
 Guard g(Profile::Console);ready(g,0);assert(g.begin(700,true));assert(d5(g,700,4));assert(g.wire(700,RUN));
 for(int i=750;i<=2700;i+=50){g.sample(i,true);d5(g,i,4);}assert(g.status(2700)==Status::Lost);
 ready(g,3000);assert(g.begin(3700,true));uint8_t s[]={0xf0,2,1,1,0,4,0xf1};assert(g.packet(3700,s,7));assert(g.status(3700)==Status::Safety);
 ready(g,4000);assert(g.begin(4700,true));int32_t p[33]={2400};for(int i=1;i<=32;++i)p[i]=(i%2?-1:1)*((0x66A55555u>>(32-i)&1)?2400:1000);
 assert(g.pulses(4700,p,33));assert(g.status(4700)==Status::Safety);
 ready(g,5000);assert(g.wire(5700,RUN));assert(!g.begin(5700,true));
 ready(g,6000);assert(g.begin(6700,true));assert(g.status(6700)==Status::Pending);
 for(int i=6750;i<=9700;i+=50){g.sample(i,true);g.wire(i,STOP);d5(g,i,0);}
 assert(g.status(9700)==Status::Lost);
 ready(g,10000);assert(g.begin(10700,true));assert(d5(g,10700,4));assert(g.status(10700)==Status::Pending);
 assert(g.wire(10700,RUN));assert(g.status(10700)==Status::Active);g.sample(10710,false);assert(g.status(10710)==Status::KeyOpen);
 for(int i=10720;i<11400;i+=50){g.sample(i,true);g.wire(i,RUN);d5(g,i,4);assert(g.status(i)!=Status::Active);}
}

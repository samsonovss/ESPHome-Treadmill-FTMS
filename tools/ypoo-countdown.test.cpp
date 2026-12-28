#include "ypoo_guard.h"
#include <cassert>
using namespace ypoo;
constexpr uint32_t stop=0x99959669u,run=0x99965595u;
const uint8_t count[]={0xf0,2,1,2,0,5,0xf1};
void state(Guard &g,unsigned t,bool running){
 uint8_t p[21]={0xf0,2,15};p[20]=0xf1;if(running){p[3]=4;p[7]=10;}
 for(int i=1;i<19;++i)p[19]+=p[i];
 g.packet(t,p,21);
}
int main(){for(int scenario=0;scenario<8;++scenario){
 Guard g(Profile::Console);
 for(unsigned t=0;t<=700;t+=50){g.sample(t,true);if(t>=500 && t%100==0){g.wire(t,stop);state(g,t,false);}}
 assert(g.status(700)==Status::Ready);
 if(scenario!=0)assert(g.begin(700,true));
 g.packet(700,count,7);
 if(scenario==1)state(g,700,false);
 if(scenario==2)g.end();
 if(scenario==3)g.sample(700,false);
 if(scenario==4)g.wire(700,0x66A55555u);
 if(scenario==5){assert(g.status(700)==Status::Pending);state(g,700,true);assert(g.status(700)==Status::Pending);g.wire(700,run);assert(g.status(700)==Status::Active);continue;}
 if(scenario==6 || scenario==7){for(unsigned t=750;t<=3700;t+=50){g.sample(t,true);g.wire(t,stop);if(scenario==6)g.packet(t,count,7);if(scenario==7 && t==1700)assert(g.status(t)==Status::Lost);}}
 unsigned base=scenario>=6?3700:700;
 for(unsigned t=base;t<=base+1500;t+=50){g.sample(t,true);state(g,t,true);g.wire(t,run);assert(g.status(t)!=Status::Active && g.status(t)!=Status::Pending);}
}}

#include "../esphome/packages/ypoo_protocol.h"
#include <cassert>
int main(){
 using namespace ypoo::protocol;
 Reader r;
 unsigned count=0;
 auto recv=[&](const uint8_t *p,std::size_t n){assert(valid(p,n));assert(n==7 && p[3]==1);++count;};
 const uint8_t good[]={0xf0,2,1,1,0,4,0xf1};
 const uint8_t noise[]={0xff,0xf0,2,255,0xf0,2,1,1,0,5,0xf1,0xf0};
 for(auto b:noise)r.push(0,b,recv);
 assert(count==0);
 for(auto b:good)r.push(1,b,recv);
 assert(count==1);
 for(unsigned i=0;i<7;++i)r.push(i<3?2:102,good[i],recv);
 assert(count==1);
 for(unsigned i=0;i<1000;++i){for(auto b:good)r.push(103+i,b,recv);}
 assert(count==1001);
 assert(speed_code(0x99965595u)==8 && speed_code(0x99960000u)==-1);
}

#include "../esphome/profile_core.h"
#include <cassert>
using namespace treadmill_profiles;
int main(){
 Profile a,b;a.id="a";a.name="A";b.id="b";b.name="B";
 a.hr_monitor_mac="A0:9E:1A:11:22:33";b.hr_monitor_mac="D4:36:39:44:55:66";
 const auto shared="11:22:33:44:55:66";
 assert(valid_store({a,b},"a"));
 assert(hr_target(a.hr_monitor_mac,shared,7)==0xA09E1A112233ULL);
 assert(hr_target(b.hr_monitor_mac,shared,7)==0xD43639445566ULL);
 b.hr_monitor_mac=a.hr_monitor_mac;assert(valid_store({a,b},"b"));
 b.hr_monitor_mac="";assert(valid_store({a,b},"b"));
 assert(hr_target(b.hr_monitor_mac,shared,7)==0x112233445566ULL);
 assert(hr_target("","112233445566",7)==0x112233445566ULL);
 assert(hr_target("","bad",7)==7);
 for(auto invalid:{"00:00:00:00:00:00","A0-9E-1A-11-22-33","xx:9E:1A:11:22:33"}){b.hr_monitor_mac=invalid;assert(!valid(b));}
}

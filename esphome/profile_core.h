#pragma once
#include <string>
#include <vector>
#include <cmath>
#include <cstdint>
namespace treadmill_profiles {
struct Profile {
 std::string id,name,gender="Male",hr_max_mode="Formula",hr_zone_method="Percent";
 std::string hr_monitor_mac,birth_date;
 int age=30,weight=70,hr_max_manual=190,resting_heart_rate=60;
};
inline int hr_hex(char c){return c>='0'&&c<='9'?c-'0':c>='A'&&c<='F'?c-'A'+10:c>='a'&&c<='f'?c-'a'+10:-1;}
inline uint64_t hr_address(const std::string &mac){
 if(mac.size()!=17)return 0;
 uint64_t addr=0;
 for(size_t i=0;i<mac.size();++i){if(i%3==2){if(mac[i]!=':')return 0;continue;}int d=hr_hex(mac[i]);if(d<0)return 0;addr=(addr<<4)|d;}
 return addr;
}
inline uint64_t hr_target(const std::string &personal,const std::string &shared,uint64_t fallback){
 const auto addr=hr_address(personal);if(addr)return addr;
 // Shared setting previously accepted unseparated addresses as well.
 uint64_t value=0;unsigned count=0;
 for(char c:shared){int d=hr_hex(c);if(d>=0){value=(value<<4)|d;++count;}}
 return count==12&&value?value:fallback;
}
// ISO calendar dates, without relying on epoch conversion for pre-1970 births.
inline bool calendar_date(const std::string &s){
 if(s.size()!=10||s[4]!='-'||s[7]!='-')return false;
 for(size_t i=0;i<10;++i)if(i!=4&&i!=7&&(s[i]<'0'||s[i]>'9'))return false;
 const int y=(s[0]-'0')*1000+(s[1]-'0')*100+(s[2]-'0')*10+s[3]-'0';
 const int m=(s[5]-'0')*10+s[6]-'0',d=(s[8]-'0')*10+s[9]-'0';
 const int days[]={31,28+(y%4==0&&(y%100!=0||y%400==0)),31,30,31,30,31,31,30,31,30,31};
 return y>0&&m>=1&&m<=12&&d>=1&&d<=days[m-1];
}
inline int completed_years(const std::string &birth,const std::string &today){
 if(!calendar_date(birth)||!calendar_date(today)||birth>today)return -1;
 int age=0;for(size_t i=0;i<4;++i)age=age*10+(today[i]-birth[i]);
 return age-(today.compare(5,5,birth,5,5)<0);
}
inline bool supported_age(int age){return age>=16&&age<=100;}
inline void refresh_age(Profile &p,const std::string &today){
 const int age=completed_years(p.birth_date,today);if(supported_age(age))p.age=age;
}
inline bool valid(const Profile &p){
 if(!p.birth_date.empty()&&!calendar_date(p.birth_date))return false;
 if(!p.hr_monitor_mac.empty()&&!hr_address(p.hr_monitor_mac))return false;
 if(p.id.empty()||p.id.size()>24||p.name.empty()||p.name.size()>60)return false;
 for(unsigned char c:p.id)if(!((c>='a'&&c<='z')||(c>='0'&&c<='9')||c=='-'))return false;
 for(unsigned char c:p.name)if(c<32||c==127)return false;
 return p.age>=16&&p.age<=100&&p.weight>=40&&p.weight<=100&&p.hr_max_manual>=120&&p.hr_max_manual<=230&&p.resting_heart_rate>=30&&p.resting_heart_rate<=110&&(p.gender=="Male"||p.gender=="Female")&&(p.hr_max_mode=="Formula"||p.hr_max_mode=="Manual")&&(p.hr_zone_method=="Percent"||p.hr_zone_method=="Karvonen");
}
inline bool same_settings(const Profile&a,const Profile&b){return a.age==b.age&&a.weight==b.weight&&a.gender==b.gender&&a.hr_max_mode==b.hr_max_mode&&a.hr_max_manual==b.hr_max_manual&&a.resting_heart_rate==b.resting_heart_rate&&a.hr_zone_method==b.hr_zone_method;}
inline bool valid_store(const std::vector<Profile>&items,const std::string&active){
 if(items.empty()||items.size()>8)return false;
 bool found=false;
 for(size_t i=0;i<items.size();++i){if(!valid(items[i]))return false;if(items[i].id==active)found=true;for(size_t j=0;j<i;++j)if(items[j].id==items[i].id)return false;}return found;
}
}

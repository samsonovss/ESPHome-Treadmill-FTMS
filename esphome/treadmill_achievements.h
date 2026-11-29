#pragma once
// All adapter calls hold recorder FsLease. Only the worker advances the ledger.
#include "achievements_core.h"
namespace treadmill_recorder::rewards {
using namespace treadmill_achievements;
enum class Read { ready, missing, unavailable };
inline std::string dir(){return engine.base+"/achievements";}
inline std::string path(const std::string &owner){return dir()+"/"+owner+".v1";}
inline std::string ready_owner, failed_owner, urgent_owner;
inline std::string scan_owner;
inline std::unique_ptr<Ledger> scan;
inline uint32_t retry_at=0;
inline bool scan_dirty=false;

inline Read load(const std::string &owner,Ledger &s){
  FILE *f=fopen(path(owner).c_str(),"rb");
  if(!f)return errno==ENOENT?Read::missing:Read::unavailable;
  bool ok=fread(&s,1,sizeof(s),f)==sizeof(s)&&fgetc(f)==EOF&&!ferror(f);
  if(fclose(f)!=0)ok=false;
  return ok&&s.version==1&&s.cursor<=engine.sequence&&s.weeks<=week_count?Read::ready:Read::unavailable;
}
inline bool commit(const std::string &owner,const Ledger &s){
  if(mkdir(dir().c_str(),0700)!=0&&errno!=EEXIST)return false;
  // Same-mount sync+rename: never advance the cursor without its totals and badges.
  const auto dest=path(owner);
  return library_atomic(dest,std::string(reinterpret_cast<const char*>(&s),sizeof(s)));
}

inline Goals current_goals(const std::string &owner){
  Goals out{};
  const auto p=engine.base+"/personal-presets/"+owner+"/goals.json";
  FILE *f=fopen(p.c_str(),"rb");
  if(!f){if(errno!=ENOENT)ESP_LOGW("achievements","Cannot open goals at workout save");return out;}
  struct stat st{};bool ok=stat(p.c_str(),&st)==0&&st.st_size>0&&st.st_size<=8192;
  std::string body(ok?size_t(st.st_size):0,'\0');
  if(ok)ok=fread(body.data(),1,body.size(),f)==body.size();
  if(fclose(f)!=0)ok=false;
  if(ok)ok=esphome::json::parse_json(body,[&](JsonObject root){
    JsonObject o=root["items"][0].as<JsonObject>();
    if(root["items"].size()!=1||!o["name"].is<const char*>()||strcmp(o["name"].as<const char*>(),"goals-v1")||
       !o["mask"].is<int>()||!o["values"].is<JsonArray>()||o["values"].size()!=5)return false;
    const int mask=o["mask"].as<int>();if(mask<0||mask>31)return false;
    for(unsigned i=0;i<5;++i){auto v=o["values"][i];if(!v.is<int>()||v.as<int>()<1||v.as<int>()>goal_maxima[i])return false;}
    for(unsigned i=0;i<5;++i)if(mask&(1u<<i))out.target[i]=o["values"][i].as<int>();
    return true;
  });
  if(!ok)ESP_LOGW("achievements","Invalid or unreadable goals at workout save");
  return out;
}
inline std::string journal(bool eligible,const Goals &g){
  if(!eligible)return ",\"achievement_eligible\":false";
  if(!std::any_of(g.target.begin(),g.target.end(),[](auto v){return v!=0;}))return {};
  // Snapshot the exact targets used at finish, in the same atomic commit as the
  // workout. Replaying after a power cut must not use later settings.
  std::string out=",\"achievement_goals\":[";
  for(unsigned i=0;i<5;++i){if(i)out+=',';out+=std::to_string(g.target[i]);}
  return out+"]";
}
inline Workout workout(double km,double sec,int64_t start,int64_t end,bool wall,const Goals &g){
  const auto stamp=wall&&end>=start&&end>0?end:(wall?start:0);
  return {units(km),units(sec),stamp>0?uint64_t(stamp)*1000:1,wall?calendar(start):Calendar{},g};
}

// Filtered streaming parse keeps even long Zwift/phase arrays out of RAM.
// Limit on-disk input to the same bound as archive ownership assignment.
struct FileReader{
  FILE *f;
  int read(){return fgetc(f);}
  size_t readBytes(char *data,size_t n){return fread(data,1,n,f);}
};
inline Read read_workout(const std::string &p,const std::string &id,std::string &owner,Workout &w,bool &eligible){
  eligible=false;owner.clear();
  FILE *f=fopen(p.c_str(),"rb");
  if(!f)return errno==ENOENT?Read::missing:Read::unavailable;
  struct stat st{};
  if(stat(p.c_str(),&st)!=0){fclose(f);return Read::unavailable;}
  if(st.st_size<1||st.st_size>65536){fclose(f);return Read::missing;}
  JsonDocument filter,doc;
  for(const char *key:{"id","start","end","wall_time_valid","interrupted","distance_km","duration_sec","achievement_eligible"})filter[key]=true;
  filter["profile"]["id"]=true;
  filter["achievement_goals"][0]=true;
  FileReader reader{f};
  const auto err=deserializeJson(doc,reader,DeserializationOption::Filter(filter));
  bool ok=!ferror(f);if(fclose(f)!=0)ok=false;
  if(!ok||err==DeserializationError::NoMemory)return Read::unavailable;
  if(err||!doc["id"].is<const char*>()||id!=doc["id"].as<const char*>())return Read::missing;
  const char *o=doc["profile"]["id"] | "";
  owner=o;
  if(owner.empty()||owner.size()>24||owner.find_first_not_of("abcdefghijklmnopqrstuvwxyz0123456789-")!=std::string::npos){owner.clear();return Read::ready;}
  if((doc["interrupted"] | false)||!(doc["achievement_eligible"] | true))return Read::ready;
  Goals g{};
  auto targets=doc["achievement_goals"].as<JsonArray>();
  if(targets.size()==5)for(unsigned i=0;i<5;++i)if(targets[i].is<unsigned>()&&targets[i].as<unsigned>()<=unsigned(goal_maxima[i]))g.target[i]=targets[i].as<unsigned>();
  const auto start=parse_epoch(doc["start"] | ""),end=parse_epoch(doc["end"] | "");
  w=workout(doc["distance_km"].is<double>()?doc["distance_km"].as<double>():0,doc["duration_sec"].is<double>()?doc["duration_sec"].as<double>():0,start,end,start>0&&(doc["wall_time_valid"] | true),g);
  eligible=true;return Read::ready;
}

inline void failed(const std::string &owner){
  failed_owner=owner;retry_at=millis()+5000;
  if(ready_owner==owner)ready_owner.clear();
  if(urgent_owner==owner)urgent_owner.clear();
  scan.reset();scan_owner.clear();
}
inline bool wants_scan(){
  const auto &owner=urgent_owner.empty()?treadmill_profiles::library_owner():urgent_owner;
  return !owner.empty()&&(!urgent_owner.empty()||owner!=ready_owner)&&(owner!=failed_owner||int32_t(millis()-retry_at)>=0);
}
inline void step(){
  if(!wants_scan())return;
  const auto owner=urgent_owner.empty()?treadmill_profiles::library_owner():urgent_owner;
  if(scan_owner!=owner||!scan){
    scan.reset(new(std::nothrow) Ledger);scan_owner=owner;
    if(!scan){failed(owner);return;}
    const auto rd=load(owner,*scan);
    if(rd==Read::unavailable){failed(owner);return;}
    scan_dirty=rd==Read::missing;
  }
  // Ascending workout IDs provide deterministic migration and bounded work even
  // with holes. No directory cursor/FILE survives a lease or a workout start.
  for(unsigned n=0;n<8&&scan->cursor<engine.sequence&&!recording&&!control_busy;++n){
    char id[12];snprintf(id,sizeof id,"w%010u",unsigned(scan->cursor+1));
    std::string found;Workout w;bool eligible=false;
    if(read_workout(engine.path(id,"json"),id,found,w,eligible)==Read::unavailable){failed(owner);return;}
    if(found==owner&&eligible){
      const auto trash=engine.trash_state(id);
      if(trash=='!'){failed(owner);return;}
      if(trash=='0'||trash=='D')apply(*scan,w);
    }
    ++scan->cursor;scan_dirty=true;
  }
  if(scan->cursor<engine.sequence)return;
  if(scan_dirty&&!commit(owner,*scan)){failed(owner);return;}
  ready_owner=owner;
  if(failed_owner==owner)failed_owner.clear();
  if(urgent_owner==owner)urgent_owner.clear();
  scan.reset();scan_owner.clear();
}

// Fast path: only a committed summary may award; otherwise boot/idle replay
// will find the journal. No increments live in browser storage.
inline void saved(const std::string &owner,uint32_t seq,const Workout &w){
  if(owner.empty())return;
  if(owner!=ready_owner||owner==scan_owner){if(urgent_owner.empty())urgent_owner=owner;return;}
  auto s=std::unique_ptr<Ledger>(new(std::nothrow) Ledger);
  if(!s||load(owner,*s)!=Read::ready){failed(owner);return;}
  if(seq<=s->cursor)return;
  apply(*s,w);s->cursor=seq;
  if(!commit(owner,*s))failed(owner);
}
inline bool archive_safe(const std::string &id,bool trashed,std::string &error){
  std::string owner;Workout w;bool eligible=false;
  const auto p=trashed?engine.trash_dir(id)+"/"+id+".json":engine.path(id,"json");
  if(read_workout(p,id,owner,w,eligible)==Read::unavailable){error="achievements_unavailable";return false;}
  if(owner.empty()||!eligible)return true;
  auto s=std::unique_ptr<Ledger>(new(std::nothrow) Ledger);
  if(!s){error="achievements_unavailable";return false;}
  const auto rd=load(owner,*s);
  if(rd==Read::ready&&s->cursor>=strtoul(id.c_str()+1,nullptr,10))return true;
  if(rd==Read::unavailable){error="achievements_unavailable";return false;}
  urgent_owner=owner;error="achievements_pending";return false;
}
inline std::string response(const Ledger &s){
  std::string out="{\"earned\":{";
  bool first=true;
  auto add=[&](const std::string &key,unsigned i){if(!s.earned[i])return;if(!first)out+=',';first=false;out+=json_string(key.c_str())+":"+std::to_string(s.earned[i]);};
  for(unsigned i=0;i<7;++i){add("distance-"+std::to_string(distance_badges[i]),i);add("time-"+std::to_string(time_badges[i]),7+i);}
  for(unsigned i=0;i<6;++i)add("weeks-"+std::to_string(week_badges[i]),14+i);
  for(unsigned i=0;i<3;++i)add(goal_badges[i],20+i);
  return out+"},\"values\":{\"distance\":"+number(double(s.km)/scale)+",\"time\":"+number(double(s.sec)/(60*scale))+",\"weeks\":"+std::to_string(s.weeks)+"}}";
}
}

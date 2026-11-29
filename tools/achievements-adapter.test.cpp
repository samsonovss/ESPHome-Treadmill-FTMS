// Build against the same ArduinoJson major/version as ESPHome, without firmware.
#include <ArduinoJson.h>
#include <cassert>
#include <filesystem>
#include <memory>
#include <optional>
#include "../esphome/recorder_core.h"
#define ESP_LOGW(...) ((void)0)
namespace esphome::json {
template<class F> bool parse_json(const std::string &text,F cb){
  JsonDocument doc;return !deserializeJson(doc,text)&&cb(doc.as<JsonObject>());
}
}
namespace treadmill_storage {inline constexpr const char* BASE_PATH=""; }
namespace treadmill_profiles {inline std::string owner="p1";inline std::string library_owner(){return owner;}inline std::string library_default_owner(){return "p1";}}
struct AsyncWebServerRequest {std::optional<std::string> get_header(const char*){return {}; }};
#include "../esphome/treadmill_library_owner.h"
uint32_t millis(){return 100000;}
namespace treadmill_recorder {
inline Engine engine("");
inline bool recording=false, control_busy=false;
}
#include "../esphome/treadmill_achievements.h"
using namespace treadmill_recorder;
using namespace treadmill_recorder::rewards;
void boot(){
  ready_owner.clear();failed_owner.clear();urgent_owner.clear();scan_owner.clear();scan.reset();
  engine.sequence=0;assert(engine.initialize());
}
int main(){
  setenv("TZ","UTC0",1);tzset();
  char root[]="/tmp/awards-adapter-fixture.XXXXXX";assert(mkdtemp(root));engine.base=root;
  const std::string profile=engine.base+"/personal-presets/p1";
  std::filesystem::create_directories(profile);
  assert(library_atomic(profile+"/goals.json",R"({"items":[{"name":"goals-v1","mask":1,"values":[1000,5000,20000,10,50]}]})"));
  auto g=current_goals("p1");assert(g.target[0]==1000&&g.target[3]==0);
  const auto start=1768176000;
  // Existing valid history (no goal journal) counts only lifetime and consistency.
  assert(library_atomic(engine.path("w0000000001","json"),R"({"id":"w0000000001","profile":{"id":"p1"},"start":"2026-01-12T00:00:00Z","duration_sec":60,"distance_km":2})"));
  assert(library_atomic(engine.path("w0000000002","json"),R"({"id":"w0000000002","profile":{"id":"p2"},"start":"2026-01-12T00:00:00Z","duration_sec":180,"distance_km":9})"));
  boot();
  std::string error;
  assert(!archive_safe("w0000000001",false,error)&&error=="achievements_pending");
  step();assert(ready_owner=="p1");
  Ledger s;assert(load("p1",s)==Read::ready&&s.km==units(2)&&s.sec==units(60)&&!s.earned[20]);
  // Save a new workout and simulate power loss right after the atomic summary
  // (before saved() could commit). The restarted worker must use old targets.
  g.target[0]=3000;
  assert(library_atomic(engine.path("w0000000003","json"),std::string(R"({"id":"w0000000003","profile":{"id":"p1"},"start":"2026-01-12T00:00:00Z","end":"2026-01-12T00:02:00Z","duration_sec":120,"distance_km":3)")+journal(true,g)+"}"));
  assert(library_atomic(engine.path("w0000000004","json"),std::string(R"({"id":"w0000000004","profile":{"id":"p1"},"duration_sec":13,"distance_km":100)")+journal(false,{})+"}"));
  assert(library_atomic(engine.path("w0000000005","json"),R"({"id":"w0000000005","profile":{"id":"p1"},"interrupted":true,"duration_sec":60,"distance_km":100})"));
  boot();step();
  assert(load("p1",s)==Read::ready&&s.km==units(5)&&s.sec==units(180)&&s.weeks==1);
  assert(s.earned[0]==uint64_t(start+120)*1000&&s.earned[20]==s.earned[0]);
  // Purge the complete source archive for p1; totals and dates remain after reboot.
  assert(archive_safe("w0000000001",false,error)&&engine.purge("w0000000001"));
  assert(archive_safe("w0000000003",false,error)&&engine.purge("w0000000003"));
  boot();step();
  assert(load("p1",s)==Read::ready&&s.km==units(5)&&s.earned[20]!=0);
  const auto json=response(s);
  assert(json.find("\"distance-5\"")!=std::string::npos&&json.find("\"goals-day\"")!=std::string::npos);
  treadmill_profiles::owner="p2";
  step();assert(load("p2",s)==Read::ready&&s.km==units(9)&&!s.earned[20]);
  // Normal save commits once for a ready owner; idempotent retry preserves totals.
  Snapshot from{};strcpy(from.profile_id,"p2");from.epoch=start;
  Snapshot to=from;to.epoch=start+60;to.ms=60000;to.dist=12;to.tt=60;
  Goals on_finish;on_finish.target[0]=20000;
  assert(engine.start(from));
  assert(engine.finish_with(to,false,[&]{return journal(true,on_finish);}));
  bool eligible=false;std::string owner;Workout w;
  assert(read_workout(engine.path(engine.id,"json"),engine.id,owner,w,eligible)==Read::ready);
  assert(eligible&&owner=="p2"&&w.km==units(12)&&w.goals.target[0]==20000);
  saved(owner,engine.sequence,w);saved(owner,engine.sequence,w);
  assert(load("p2",s)==Read::ready&&s.km==units(21)&&s.earned[20]==uint64_t(start+60)*1000);
  boot();step();
  assert(load("p2",s)==Read::ready&&s.km==units(21));
}

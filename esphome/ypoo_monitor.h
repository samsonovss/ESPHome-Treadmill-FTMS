#pragma once
#include "ypoo_guard.h"
#include "ypoo_sync.h"
#include "driver/ledc.h"
#include <atomic>
#include <initializer_list>
#include <cstdio>
#include <string>
#include "driver/gpio.h"
#include "driver/uart.h"
#include "esp_timer.h"

namespace ypoo {
// This project uses ESP32-S3 with octal PSRAM and native USB. Reject duplicate
// assignments, strapping pins, flash/PSRAM, USB D+/D- and missing GPIOs.
constexpr bool valid_pins(std::initializer_list<int> pins) {
  uint64_t used=0;
  for (int n : pins) {
    if (n<1 || n>48 || n==3 || (n>=19 && n<=20) || (n>=22 && n<=37) || n==45 || n==46) return false;
    if (used & (1ULL<<n)) return false;
    used |= 1ULL<<n;
  }
  return true;
}

// Keep the IRAM handler out of the class: an inline method can put Xtensa
// literals in a separate COMDAT section, out of reach of L32R.
static void monitor_edge_isr(void *ctx);

// Allocate pins only for the selected console. The hardware cutout must remain independent.
class Monitor {
 public:
  bool enabled() const { return latched_ || change_; }
  bool pending() const {return intent_!=0;}
  bool changing() const {return change_;}
  void set_change(bool wanted){change_=wanted!=latched_;if(change_)cancel(false);}
  bool blocked() { return change_ || (latched_ && (!online_ || !authorized_ || !gpio_get_level(key_pin_) || guard_.status(clock())!=Status::Active)); }
  bool ready() { if(change_)return false; return !latched_ || (online_ && !intent_ && !authorized_ && gpio_get_level(key_pin_) && guard_.status(clock())==Status::Ready); }
  void latch() { latched_=true; }
  static uint32_t clock(){ return uint32_t(esp_timer_get_time()/1000); }
  bool outputs(int hb,bool invert,int hz,int permille,int toggle,int su,int sd,int iu,int down) {
    if(!online_)return false;
    online_=false;
    int pins[]={toggle,su,sd,iu,down};
    for(int i=0;i<5;i++) {
      pins_[i]=gpio_num_t(pins[i]);
      if(gpio_set_level(pins_[i],0)!=ESP_OK || gpio_set_direction(pins_[i],GPIO_MODE_OUTPUT)!=ESP_OK)return false;
    }
    esp_timer_create_args_t a{};a.callback=[](void *ctx){static_cast<Monitor*>(ctx)->release();};a.arg=this;a.name="ypoo_key";
    if(esp_timer_create(&a,&timer_)!=ESP_OK)return false;
    ledc_timer_config_t t{};t.speed_mode=LEDC_LOW_SPEED_MODE;t.timer_num=LEDC_TIMER_3;
    t.duty_resolution=LEDC_TIMER_12_BIT;t.freq_hz=hz;t.clk_cfg=LEDC_AUTO_CLK;
    if(ledc_timer_config(&t)!=ESP_OK)return false;
    ledc_channel_config_t c{};c.gpio_num=hb;c.speed_mode=t.speed_mode;c.channel=LEDC_CHANNEL_7;c.timer_sel=t.timer_num;
    c.duty=(4096*permille+500)/1000;c.flags.output_invert=invert;
    online_=ledc_channel_config(&c)==ESP_OK;return online_;
  }
  // Local requests are consumed once, after both independent reports of RUN.
  bool request(int kind,bool stationary) {
    if(change_)return false;
    if(!latched_)return true;
    if(dispatch_==kind && !blocked()){dispatch_=0;return true;}
    if(!stationary || !ready() || !guard_.begin(clock(),true))return false;
    intent_=kind;native_=false;
    if(!pulse(0,150))cancel(false);
    return false;
  }
  void cancel(bool mirror=true) {
    if(!latched_)return;
    const bool stop=mirror && !blocked() && d5_state_==4 && protocol::speed_code(wire_word_)>=8;
    guard_.end();intent_=dispatch_=0;authorized_=native_=false;sync_=KeySync{};sync_.exact=true;
    if(timer_){esp_timer_stop(timer_);release();}
    if(stop)pulse(0,150);
  }
  int launch(bool paused) {
    if(!online_||!intent_||!gpio_get_level(key_pin_)||guard_.status(clock())!=Status::Active)return 0;
    authorized_=true;sync_.exact=true;dispatch_=native_ ? (paused?3:1) : intent_;intent_=0;return dispatch_;
  }
  bool native() const {return native_;}
  bool authorized() const {return authorized_;}
  bool stopped_by_console() const {return stop_seen_;}
  int speed() const {return speed_;}
  int incline() const {return incline_;}
  bool sync(int speed,int incline,bool manual) {
    if(blocked())return false;
    const auto now=clock();
    if(speed!=goal_s_||incline!=goal_i_){goal_s_=speed;goal_i_=incline;changed_=false;}
    if(changed_ && manual && !sync_.ignore_console(now) && !sync_.failed && speed_<=180 &&
       protocol::speed_code(wire_word_)==speed_*7/8 && now-changed_at_>=150 && repeats_>=2){
      changed_=false;goal_s_=speed_;goal_i_=incline_;sync_.accept(speed_,incline_);return true;
    }
    if(sync_.ignore_console(now)||!manual)changed_=false;
    if(!down_.load() && !sync_.failed){auto k=sync_.step(now,speed,incline,speed_,incline_);
      if(k!=Key::NONE && !pulse(int(k),sync_.key_ms()))sync_.failed=true;}
    return false;
  }
  const char *state(){
    if(!latched_)return "OFF";
    if(!online_)return "ERROR";
    switch(guard_.status(clock())){
      case Status::KeyOpen: case Status::Safety:return "KEY";
      case Status::Active:return sync_.failed?"SYNC ERROR":sync_.active()?"SYNC":"RUN";
      case Status::Pending:return "START";
      case Status::Ready:return "READY";
      default:return "WAIT";
    }
  }
  void start(int rx, bool invert, int d5, int baud, int key_pin=47) {
    latch();
    if (attempted_) return;
    attempted_=true;
    wire_=static_cast<gpio_num_t>(rx); invert_=invert;
    gpio_config_t key{};
    key_pin_=static_cast<gpio_num_t>(key_pin);
    key.pin_bit_mask=1ULL<<key_pin; key.mode=GPIO_MODE_INPUT;
    key.pull_down_en=GPIO_PULLDOWN_ENABLE;
    if (gpio_config(&key)!=ESP_OK) return;
    gpio_config_t in{};
    in.pin_bit_mask=1ULL<<rx; in.mode=GPIO_MODE_INPUT;
    in.intr_type=GPIO_INTR_ANYEDGE;
    if (gpio_config(&in)!=ESP_OK || uart_is_driver_installed(port_)) return;
    uart_config_t cfg{};
    cfg.baud_rate=baud; cfg.data_bits=UART_DATA_8_BITS; cfg.parity=UART_PARITY_DISABLE;
    cfg.stop_bits=UART_STOP_BITS_1; cfg.flow_ctrl=UART_HW_FLOWCTRL_DISABLE; cfg.source_clk=UART_SCLK_DEFAULT;
    if (uart_param_config(port_,&cfg)!=ESP_OK ||
        uart_set_pin(port_,UART_PIN_NO_CHANGE,d5,UART_PIN_NO_CHANGE,UART_PIN_NO_CHANGE)!=ESP_OK ||
        uart_driver_install(port_,2048,0,0,nullptr,0)!=ESP_OK) return;
    // Use ESPHome's existing GPIO interrupt service. Never replace another ISR.
    if (gpio_isr_handler_add(wire_,monitor_edge_isr,this)!=ESP_OK) return;
    online_=true;
  }
  void poll(uint32_t now,bool stationary) {
    stop_seen_=false;
    if (!online_) return;
    key_=gpio_get_level(key_pin_)!=0;
    guard_.sample(now,key_);
    uint8_t bytes[256];
    int n=uart_read_bytes(port_,bytes,sizeof bytes,0);
    if (n<0) { online_=false; return; }
    for(int i=0;i<n;++i) reader_.push(now,bytes[i],[&](const uint8_t *p,std::size_t len){
      if (p[2]!=1 && p[2]!=15) return;
      last_d5_=now; d5_seen_=true; d5_state_=p[3];
      if(p[2]==1 && p[3]==2 && stationary && !intent_ && !authorized_ && guard_.status(now)==Status::Ready && guard_.begin(now,true)){
        native_=true;intent_=1;
      }
      if(p[2]==15 && (p[3]==6 || p[3]==0) && authorized_)stop_seen_=true;
      if(guard_.packet(now,p,len) && p[2]==15 && p[3]==4){
        if(speed_!=p[7] || incline_!=p[8]){speed_=p[7];incline_=p[8];changed_at_=now;changed_=authorized_ && !sync_.ignore_console(now);repeats_=1;}
        else if(repeats_<3)++repeats_;
      }
    });
    if (ready_.load(std::memory_order_acquire)) {
      uint32_t word;
      if(protocol::pulses(frame_,33,word)) {
        const int speed=protocol::speed_code(word);
        if(word==protocol::stop || word==protocol::safety || (speed>=8 && speed<=164)) {
          last_wire_=now; wire_seen_=true; wire_word_=word;
          if(word==protocol::stop && authorized_)stop_seen_=true;
          guard_.wire(now,word);
        }
      }
      ready_.store(false,std::memory_order_release);
    }
    const auto st=guard_.status(now);
    if(intent_ && st!=Status::Pending && st!=Status::Active){intent_=0;native_=false;}
    if(authorized_ && st!=Status::Active && timer_){esp_timer_stop(timer_);release();}
  }
  std::string report(uint32_t now) {
    if (!latched_) return "OFF";
    if (!online_) return "I/O ERROR";
    char buf[96];
    const bool d=d5_seen_ && now-last_d5_<1000, w=wire_seen_ && now-last_wire_<2000;
    char ds[8]="--", ws[12]="--";
    if(d) snprintf(ds,sizeof ds,"%02X",unsigned(d5_state_));
    if(w) snprintf(ws,sizeof ws,"%08X",unsigned(wire_word_));
    snprintf(buf,sizeof buf,"GPIO%d %s | D5 %s | GPIO%d %s",int(key_pin_),key_?"HIGH":"LOW",ds,int(wire_),ws);
    return buf;
  }
 private:
  friend void monitor_edge_isr(void *ctx);
  static constexpr uart_port_t port_=UART_NUM_2;
  gpio_num_t wire_=GPIO_NUM_4, key_pin_=GPIO_NUM_47;
  bool change_=false,latched_=false, attempted_=false, online_=false, invert_=false, key_=false;
  bool d5_seen_=false, wire_seen_=false;
  uint32_t last_d5_=0,last_wire_=0,wire_word_=0,edge_at_=0;
  uint8_t d5_state_=0;
  unsigned count_=34;
  int32_t work_[33]{},frame_[33]{};
  std::atomic<bool> ready_{false};
  Guard guard_{Profile::Console,6000};
  KeySync sync_{};
  int intent_=0,dispatch_=0,speed_=-1,incline_=-1,goal_s_=-1,goal_i_=-1,repeats_=0;
  bool native_=false,authorized_=false,stop_seen_=false,changed_=false;
  uint32_t changed_at_=0;
  gpio_num_t pins_[5]{};
  esp_timer_handle_t timer_=nullptr;
  std::atomic<bool> down_{false};
  void release(){for(auto pin:pins_)gpio_set_level(pin,0);down_.store(false);}
  bool pulse(int n,uint32_t ms){
    if(!online_||!timer_||!gpio_get_level(key_pin_)||down_.exchange(true))return false;
    if(gpio_set_level(pins_[n],1)!=ESP_OK || esp_timer_start_once(timer_,ms*1000)!=ESP_OK){release();return false;}
    return true;
  }
  protocol::Reader reader_;
};

static void IRAM_ATTR monitor_edge_isr(void *ctx) {
  auto *m=static_cast<Monitor*>(ctx);
  const uint32_t now=static_cast<uint32_t>(esp_timer_get_time());
  const uint32_t dt=now-m->edge_at_; m->edge_at_=now;
  if(dt>=5000) {
    if(m->count_==33 && !m->ready_.load(std::memory_order_acquire)) {
      for(unsigned i=0;i<33;++i) m->frame_[i]=m->work_[i];
      m->ready_.store(true,std::memory_order_release);
    }
    m->count_=0; return;
  }
  if(m->count_<33) {
    bool high=(gpio_get_level(m->wire_)!=0)^m->invert_;
    m->work_[m->count_++]=high ? -int32_t(dt) : int32_t(dt);
  } else m->count_=34;
}

inline Monitor monitor;
}

namespace treadmill_console {
inline bool blocked() { return ypoo::monitor.blocked(); }
inline bool enabled() { return ypoo::monitor.enabled(); }
inline bool ready() { return ypoo::monitor.ready(); }
inline bool request(int kind,bool stationary) { return ypoo::monitor.request(kind,stationary); }
inline void cancel(){ypoo::monitor.cancel();}
}

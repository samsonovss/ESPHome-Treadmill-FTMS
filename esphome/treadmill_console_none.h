#pragma once
namespace treadmill_console {
constexpr bool blocked() { return false; }
constexpr bool enabled(){return false;}
constexpr bool ready(){return true;}
constexpr bool request(int,bool){return true;}
inline void cancel(){}
}

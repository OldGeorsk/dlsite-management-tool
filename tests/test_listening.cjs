// Synthetic media clock, no wall-clock waits or files.
const assert = require("node:assert/strict");
const vm = require("node:vm");
const outputs = [];
let now = new Date(2026,11,25,23,59,50).getTime();
const ctx = vm.createContext({
  window: new EventTarget(), crypto: require("node:crypto").webcrypto, URL,
  state:{localSession:"demo"}, location:{href:"http://127.0.0.1/"},
  Date:class extends Date {static now(){return now;}}, fetch:async (_,options)=>{
    outputs.push(JSON.parse(options.body));
    return {ok:true,json:()=>({})};
  }
});
vm.runInContext(require("node:fs").readFileSync("static/listening.js","utf8"),ctx);
const audio = Object.assign(new EventTarget(),{currentTime:0, playbackRate:1,duration:180});
const tracker = ctx.trackListening(audio);
function start(){
  audio.currentTime=0;
  tracker.attach({url:"/api/audio?id=fixture",listening:{revision:0,enabled:true}});
  event("playing");
}
function event(type){audio.dispatchEvent(new Event(type));}
function progress(ms){
  audio.currentTime+=ms/1000*audio.playbackRate;
  now+=ms;
  event("timeupdate");
}
start();
progress(10000);
event("waiting");
now+=5000;
event("playing");
audio.playbackRate=2;
event("ratechange");
progress(19999);
assert.equal(outputs.length,0);
progress(1);
assert.deepEqual(outputs.map(x=>x.elapsed),[10000,20000]);
const first=outputs.at(-1).play;
event("pause");
now+=1799999;
event("playing");
progress(10000);
assert.equal(outputs.at(-1).play,first);
assert.equal(outputs.at(-1).elapsed,30000);
event("pause");
now+=1800000;
event("playing");
progress(30000);
assert.notEqual(outputs.at(-1).play,first);
const size=outputs.length;
audio.duration=15;
audio.playbackRate=1;
start();
progress(2000);
event("seeking");
audio.currentTime=14;
event("seeked");
progress(1000);
event("ended");
assert.equal(outputs.length,size);
start();
progress(15000);
event("ended");
assert.equal(outputs.at(-1).elapsed,15000);
tracker.stop();
console.log("Playback thresholds, rollover, speed, seek and pause passed.");

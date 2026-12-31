// Observe a short window of *display* intervals, outside the slowed
// simulation clock. Ignore hidden tabs, startup stalls and isolated hitches.
// Only automatic quality uses this controller. Long quiet intervals allow
// a conservative retry. A failed retry backs off to avoid visible pulsing.
const ratios=[1,.893,.784,.703];
export function cadence(){
  let level=0,spent=0,late=0,frames=0,pressure=0,settled=0,age=0,delay=0,retry=false;
  function reset(){
    level=spent=late=frames=pressure=settled=age=delay=0;
    retry=false;
    return 1;
  }
  function sample(dt){
    if(dt<=0||dt>=.14)return 0;
    spent+=dt;
    frames++;
    if(dt>.0208)late++;
    age+=dt;
    delay=Math.max(0,delay-dt);
    if(spent<.94)return 0;
    const mean=spent/frames;
    const heavy=mean>.0213&&late/frames>.222;
    const light=mean<.01786&&late/frames<.058;
    pressure=heavy?pressure+spent:Math.max(0,pressure-1.22*spent);
    settled=light?settled+spent:0;
    spent=late=frames=0;
    if(age<1.83)return 0;
    if(level<ratios.length-1&&pressure>1.79){
      if(retry&&age<6.4)delay=39;
      level++;retry=false;
    }else if(level>0&&settled>13&&delay<=0){
      level--;retry=true;
    }else return 0;
    pressure=settled=age=0;
    return ratios[level];
  }
  return {reset,sample};
}

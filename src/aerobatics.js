import {clamp,mix,ramp,bell,PI,TAU} from './math.js';

// A climbing pair take different lines through a shared column of air.
// Body attitude anticipates a change of direction. The hand feathers and
// the feet follow it in the rig instead of following the path rigidly.
export function flightLine(b,aspect,wind,t){
  const wide=clamp((aspect-.8)/1.04);
  const adjust=clamp(Math.sqrt(.8/aspect),.715,1.19);
  const beat=b.phase;
  if(b.intro){
    const u=b.age, arrive=ramp(-3.62,-.31,u);
    const v=Math.min(u,0), q=Math.max(u,0);
    const bank=bell(u,.925,.414);
    const dip=bell(u,1.19,.463);
    b.x=.738+.164*v+.087*q+.094*Math.max(0,q-.92)**1.85+.014*Math.sin(3.05*u)*dip;
    b.y=.237-.043*v+.034*(1-arrive)*Math.sin(v*1.53)-.065*q+.017*q*q+.109*dip+.012*Math.sin(4.1*u)*bank;
    b.z=4.45*adjust+.29*Math.sin(.91*u)+1.25*(1-arrive)-.63*bank+.56*ramp(1.06,2.11,q);
    b.yaw=-.665+.138*Math.sin(1.86*u)-wide*.105-.44*bank+.624*ramp(1.02,2.12,q);
    b.pitch=.366-.213*Math.sin(1.79*u)-.391*bank+.303*bell(u,1.57,.305);
    b.roll=-.355+.221*Math.sin(1.95*u)+.668*bank-.413*bell(u,1.48,.3);
    b.glide=.984*(.08+.92*ramp(-2.96,-1.07,u))*(1-ramp(.22,.449,u))*(1-.76*bell(u,-.72,.19))+
       .64*ramp(.66,.96,u)*ramp(1.64,1.32,u);
    b.launch=0;b.dive=bank;
  }else{
    const p=clamp(b.age/b.duration);
    const s=b.seed, pattern=b.pattern;
    const alpha=TAU*p;
    const rush=pattern===0||pattern===3||pattern===5;
    const ascent=b.low?1-(1-clamp(p/(rush?.426:.526)))**2.81:1;
    const launch=b.low?1-ramp(.018,.218,p):0;
    const late=ramp(.611,.97,p);
    const approach=ramp(.054,.389,p);
    const sweep=Math.pow(Math.sin(PI*clamp(p*(pattern===1?1.141:1.052))),1.52);
    // Vary the apparent speed at the apex of a turn. Horizontal motion
    // always continues, including the tightest bank near the camera.
    const kink=pattern===2?.583:pattern===4?.662:pattern===3?.419:.54;
    const turn=bell(p,kink,.142);
    const feint=pattern===2||pattern===4;
    const along=b.low?p*(.686+.314*p):p;
    const side=mix(b.riseX,1.189,along+.024*Math.sin(2*alpha)*Math.sin(PI*p))
      -.031*turn+.014*Math.sin(1.43*alpha+s)*Math.sin(PI*p);
    const pulse=Math.sin(s+alpha*1.42)*(.024+wind*.011);
    const arch=b.low?mix(.72,b.peak,ascent)+ramp(.527,1,p)*(b.exitY-b.peak):
        mix(.358,.08+b.exitY*.86,p)-sweep*(pattern===1?.163:.124);
    const dive=(pattern===2?.156:pattern===4?.216:pattern===5?.114:.055)*bell(p,kink+.047,feint?.145:.193);
    const gust=wind*.65*Math.sin(4.57*t+.3*s)+.36*Math.sin(2.54*t+s);
    const near=mix(b.zNear*adjust,3.21,pattern===1?.62:pattern===3?.46:.104);
    b.glide=ramp(b.glideStart-.049,b.glideStart+.051,p)*
      ramp(b.glideStart+b.glideSpan+.062,b.glideStart+b.glideSpan-.037,p);
    b.glide*=1-.89*bell(p,kink+.18,.089);
    const beatAmp=(1-b.glide)*(1+.69*launch);
    b.x=b.dir===1?side:1-side;
    b.y=Math.max(.146,arch+pulse+dive)+.0046*Math.cos(beat-.64)*beatAmp+.008*gust;
    b.z=mix(b.zFar,near,sweep)+.41*Math.sin(alpha+s)-.234*turn+.017*gust;
    const angle=.306+.621*approach-.99*late+.124*Math.sin(alpha+s)+.18*launch-.41*ramp(.36,.69,p)+.36*turn;
    b.yaw=b.dir>0?-angle:angle-PI;
    const pounce=(pattern===2||pattern===4?.56:.285)*(bell(p,kink+.168,.104)-bell(p,kink-.033,.106));
    b.pitch=.176+.819*launch+.168*Math.cos(alpha+s*.63)+pounce-
      .259*(b.exitY>.29?1:0)*late+.043*Math.cos(beat-.23)*beatAmp+.032*gust;
    const bank=(pattern%2===0?1:-1)*(.675*turn-.47*bell(p,kink+.197,.107));
    b.roll=b.dir*(b.bank+.288*Math.sin(alpha*1.38+s)+bank+.384*late+.061*Math.sin(beat+1.4)*beatAmp+.062*gust);
    b.launch=launch;
    b.dive=clamp(-pounce*1.94,-1,1);
  }
  // A bird skirting the crown banks away from the twigs. Roll before
  // crossing the dense leaves, with a little green reflected skylight.
  const treeWidth=mix(.277,.148,wide);
  const branch=ramp(treeWidth+.116,treeWidth-.051,b.x)*ramp(-.117,.018,b.x);
  const thicket=ramp(.694,.811,b.x)*ramp(.333,.568,b.y)*ramp(1.073,.948,b.x);
  b.crossing=Math.max(branch,thicket);
  if(!b.intro){
    const lean=bell(b.x,treeWidth-.017,.132)*ramp(.692,.352,b.y);
    b.roll+=b.dir*.411*lean;
    b.pitch+=.078*lean;
    b.yaw-=b.dir*.159*lean;
  }
  const flee=t-(b.startleAt??-100);
  b.alarm=ramp(.015,.112,flee)*(1-ramp(.153,.67,flee));
  if(b.alarm>0){
    const deflect=b.startleDir||1;
    const v=b.alarm;
    b.x+=deflect*.024*v;
    b.y-=Math.min(.078,b.y*.31)*v;
    b.roll+=deflect*.498*v;
    b.yaw-=.216*v;
    b.pitch+=v*ramp(.65,.18,flee)*.357;
    b.glide*=1-v;
  }
  const call=t-(b.callAt??-100);
  b.open=bell(call,.067,.051)+.527*bell(call,.214,.042);
  b.pan=clamp(1.68*(b.x-.5),-1,1);
}

export function fallAttitude(b,elapsed){
  const p=b.path;
  const t=elapsed;
  const follow=ramp(.041,.522,t);
  b.fall=follow;
  const twist=1-Math.exp(-3.51*t);
  const kick=bell(t,.128,.078);
  b.phase=p.phase+(.119-.119*Math.exp(-t/.119))*25+.83*ramp(.16,.41,t);
  b.roll=p.roll+b.dir*(b.spin*.54*twist+.322*kick+.875*t);
  b.pitch=p.pitch+.12*kick-(.517+p.pitch*.43)*twist-.528*t;
  b.yaw=p.yaw+b.dir*(.368*twist+.711*t*t);
  const settle=ramp(0,.129,t);
  b.open=p.open*(1-settle);b.launch=p.launch*(1-settle);
  b.alarm=p.alarm*(1-settle);b.dive=mix(p.dive,1,settle);
  b.glide=p.glide*(1-ramp(.016,.112,t));
}

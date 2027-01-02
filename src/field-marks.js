// Common feather coordinates are in millimetres before the flight or
// retrieval skeleton is applied. The two poses keep identical field marks.
export const profiles=`
uniform int breed;
void profileShape(inout vec3 p){
  if(breed<2)return;
  float x=p.x;
  float neck=smoothstep(108.,212.,x);
  float crown=smoothstep(191.,242.,x)*(1.-smoothstep(273.,297.,x));
  float bill=smoothstep(279.,358.,x);
  if(breed==3){
    // Long thin neck, slim cheeks and two central spear-shaped rectrices.
    p.x+=20.*neck;
    p.z*=1.-.106*neck;
    p.y=mix(p.y,24.+.845*(p.y-24.),neck*(1.-crown));
    if(info.x>3.5&&info.x<4.5&&info.w>.5&&info.w<1.5){
      float shaft=1.-smoothstep(4.,13.,abs(p.z));
      p.x-=shaft*94.*smoothstep(176.,272.,-x);
    }
  }else{
    float compactHead=breed==4?1.:breed==5?.69:.36;
    p.x-=compactHead*(17.*neck+21.*bill);
    p.y+=smoothstep(37.,69.,p.y)*crown*compactHead*11.;
    p.z*=1.+.097*crown*compactHead-.11*bill;
  }
  if(info.x>3.5&&info.x<4.5&&info.w>2.5&&info.w<3.5){
    p.x=-154.-95.*uv.y;
    p.y=24.-41.*smoothstep(0.,.91,uv.y);
  }
}`;

export const markings=`
uniform int breed;
void bodyMarks(vec3 p,float arc,vec3 fine,vec3 tufts,float relief,float nv,float nl,
               inout vec3 color,inout vec3 gleam){
  float x=p.x+tufts.r*3.+fine.g;
  float y=p.y+tufts.b*2.+fine.r;
  float light=sat(nl*.54+.56);
  float grain=1.+fine.r*.13+tufts.g*.107+.137*relief;
  vec3 pearl=vec3(.935,.917,.851),coal=vec3(.079,.086,.096);
  float back=1.-smoothstep(.56,1.29,arc);
  float tail=1.-smoothstep(-160.,-126.,x);
  float bib=smoothstep(24.,92.,x-13.*sin(arc));
  float head=smoothstep(139.,164.,x+5.*sin(1.7*arc));
  float stripes=.5+.5*sin(1.13*x+sin(5.31*arc)+3.6*tufts.b+1.7*fine.g);
  float micro=1.-smoothstep(.94,3.71,fwidth(x));
  vec3 body=mix(vec3(.78,.76,.702),vec3(.438,.399,.354),back);
  vec3 face=coal;
  gleam*=.122;
  if(breed==2){
    float mask=y-35.-.124*(x-242.)+4.*sin(x*.067);
    float width=6.+11.*(1.-smoothstep(197.,258.,x));
    float border=(1.-smoothstep(width,width+3.,abs(mask)))*smoothstep(158.,196.,x);
    float green=border*(1.-smoothstep(width-2.8,width,abs(mask)));
    face=mix(vec3(.637,.252,.105),vec3(.96,.804,.545),border);
    face=mix(face,vec3(.038,.312,.231),green);
    gleam+=green*vec3(.034,.154,.122)*(.26+light)*(.41+.65*nv+.44*fine.r);
    vec2 spot=fract(vec2(x*.081+tufts.b*.26,arc*5.38+fine.b*.18+sin(x*.1)))-.5;
    float dotting=1.-smoothstep(.102,.27,length(spot)+relief*.11);
    body=mix(body,vec3(.825,.625,.423)*mix(1.,.29,dotting),bib);
    body=mix(body,pearl,band(36.,53.,x-3.*arc,2.2)*(1.-back));
    body=mix(body,mix(coal,vec3(.971,.792,.359),band(1.48,2.44,arc,.17)),tail);
  }else if(breed==3){
    face=mix(vec3(.161,.093,.075),vec3(.469,.281,.166),.22+.73*nv);
    float ribbon=band(1.04,1.48,arc+(x-181.)*.021,.16)*(1.-smoothstep(173.,223.,x));
    face=mix(face,pearl,ribbon);
    body=mix(body,pearl,bib*(1.-back));
    body=mix(body,coal,tail);
    gleam+=vec3(.075,.034,.017)*head*light*(.34+nv);
  }else if(breed==4){
    head=smoothstep(147.,168.,x+arc*4.);
    float cheek=length((vec2(x,y)-vec2(264.,18.))/vec2(13.,14.));
    float patchWhite=1.-smoothstep(.87,1.08,cheek);
    face=mix(vec3(.046,.116,.113),pearl,patchWhite);
    gleam+=head*(1.-patchWhite)*vec3(.021,.083,.051)*light*(.6+tufts.b+nv);
    body=mix(pearl,coal,max(tail,back*(1.-bib)));
    body=mix(body,pearl,bib);
  }else{
    face=mix(vec3(.381,.113,.055),vec3(.836,.343,.104),.24+.46*nv+.29*light);
    gleam+=head*vec3(.154,.046,.016)*(.31+light)*(.49+tufts.r);
    body=mix(vec3(.703,.71,.691),vec3(.442,.452,.446),back);
    body=mix(body,coal,max(tail,smoothstep(17.,64.,x-arc*4.)));
  }
  body*=1.-(1.-bib)*(.075+.181*micro*stripes);
  float eye=1.-smoothstep(6.,10.,length((p.xy-vec2(265.,40.5))*vec2(.94,1.07)));
  color=mix(mix(body,face,head)*grain,coal,eye*.83);
}

vec3 vaneMarks(vec3 color,float kind,float part,vec2 uv,float top,float id,float span){
  float grey=dot(color,vec3(.265,.642,.093));
  float bar=band(.44,.844,uv.y,.023);
  vec3 greyWing=grey*vec3(1.015,.988,.954);
  if(kind>3.5)return greyWing*(breed==3?.54:.79);
  if(breed==4){
    float patchLight=held?band(.51,1.55,part,.195):band(112.,298.,span,13.);
    return mix(greyWing*vec3(.353,.393,.442),vec3(.96,.949,.886)*(.89+.14*id),patchLight);
  }
  if(breed==5)return greyWing*vec3(.749,.821,.842);
  if(part>.5&&part<1.5){
    vec3 jewel=breed==2?vec3(.027,.418,.281):vec3(.296,.243,.126);
    if(held)bar=smoothstep(.018,.156,color.b-color.r);
    return mix(greyWing,jewel*(.74+.69*id),bar*top);
  }
  return mix(color,greyWing,.73);
}
`;

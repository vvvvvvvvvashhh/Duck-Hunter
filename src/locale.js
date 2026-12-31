import {withLooks} from './looks.js';
import {withHand} from './wordsHand.js';
import {english} from './words.js';
import {easternWords} from './wordsEast.js';
import {worldWords} from './wordsWorld.js';

export const lexicon=withHand(withLooks({en:english,...easternWords,...worldWords}));
const available=k=>Object.hasOwn(lexicon,k);

export function detect(languages){
  for(const raw of languages){
    if(typeof raw!=='string'||!raw)continue;
    let code;
    try{code=new Intl.Locale(raw.replaceAll('_','-'))}catch{continue}
    const {language,region,script}=code;
    if(language==='zh'||language==='yue'||language==='cmn'){
      const traditional=script?script==='Hant':language==='yue'||['TW','HK','MO'].includes(region);
      return traditional?'zh-TW':'zh-CN';
    }
    if(language==='pt')return 'pt-BR';
    if(available(language))return language;
  }
  return 'en';
}
export function format(template,values){
  return template.replace(/\{(\w+)\}/g,(_,k)=>values[k]);
}
export function translator(read,save){
  const select=document.getElementById('language');
  const system=()=>detect([...(navigator.languages||[]),navigator.language]);
  let choice=read('language','auto');
  if(!available(choice))choice='auto';
  const api={};
  const auto=new Option('','auto');
  select.append(auto);
  for(const [id,row] of Object.entries(lexicon)){
    const opt=new Option(row.name,id);
    opt.lang=id;
    select.append(opt);
  }
  function apply(){
    const fromSystem=system(),locale=choice==='auto'?fromSystem:choice;
    const t=lexicon[locale];
    document.documentElement.lang=locale;
    document.documentElement.classList.toggle('cjk',/^(zh|ko|ja)/.test(locale));
    document.title=t.game;
    auto.textContent=t.auto+' · '+lexicon[fromSystem].name;
    select.setAttribute('aria-label',t.language);
    select.value=choice;
    document.getElementById('localeName').textContent=t.name;
    document.getElementById('locale').title=t.language+' · '+(choice==='auto'?t.auto:t.name);
    document.getElementById('edition').textContent=t.title;
    document.getElementById('mastTitle').textContent=t.title.toUpperCase();
    const n=new Intl.NumberFormat(locale);
    const percent=new Intl.NumberFormat(locale,{style:'percent',maximumFractionDigits:0});
    Object.assign(api,{t,locale,number:n.format,percent:percent.format,
      round:value=>format(t.round,{n:String(value).padStart(2,'0')})});
    api.change?.();
  }
  select.addEventListener('change',()=>{
    choice=available(select.value)?select.value:'auto';
    save('language',choice);
    apply();
  });
  addEventListener('languagechange',apply);
  apply();
  return api;
}

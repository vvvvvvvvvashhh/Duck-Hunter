// Compact instrument legends use native terms so that a locale switch
// also changes the viewfinder, film names and the expanded help card.
const names={
  en:['Ultra','Reticle','Classic','Dot','Filter','Clear','Cinema','Amber','Pine','Silver','Hold to preview'],
  'zh-CN':['极致','准心','经典','微点','滤镜','原色','电影','琥珀','松烟','银盐','按住预览全景'],
  'zh-TW':['極致','準星','經典','光點','濾鏡','原色','電影','琥珀','松煙','銀鹽','按住預覽全景'],
  ja:['極致','照準','標準','ドット','フィルター','自然','シネマ','琥珀','深緑','銀塩','長押しでプレビュー'],
  ko:['최상','조준점','기본','점','필터','자연','영화','호박빛','솔빛','은빛','길게 눌러 미리보기'],
  fr:['Ultra','Viseur','Classique','Point','Filtre','Nature','Cinéma','Ambre','Pin','Argent','Maintenir pour voir'],
  de:['Ultra','Visier','Klassisch','Punkt','Filter','Natur','Kino','Bernstein','Kiefer','Silber','Zum Ansehen halten'],
  es:['Ultra','Mira','Clásica','Punto','Filtro','Natural','Cine','Ámbar','Pino','Plata','Mantén pulsado para ver'],
  'pt-BR':['Ultra','Mira','Clássica','Ponto','Filtro','Natural','Cinema','Âmbar','Pinho','Prata','Segure para visualizar'],
  it:['Ultra','Mirino','Classico','Punto','Filtro','Naturale','Cinema','Ambra','Pino','Argento','Tieni premuto per vedere'],
  ru:['Ультра','Прицел','Классика','Точка','Фильтр','Природа','Кино','Янтарь','Сосна','Серебро','Удерживайте для просмотра'],
  pl:['Ultra','Celownik','Klasyczny','Punkt','Filtr','Natura','Kino','Bursztyn','Sosna','Srebro','Przytrzymaj, aby zobaczyć'],
  tr:['Ultra','Nişangâh','Klasik','Nokta','Filtre','Doğal','Sinema','Kehribar','Çam','Gümüş','Önizlemek için basılı tut'],
  nl:['Ultra','Vizier','Klassiek','Punt','Filter','Natuur','Film','Amber','Dennen','Zilver','Ingedrukt houden voor voorbeeld'],
  id:['Ultra','Bidikan','Klasik','Titik','Filter','Alami','Sinema','Ambar','Pinus','Perak','Tahan untuk pratinjau'],
  vi:['Tối đa','Tâm ngắm','Cổ điển','Chấm','Bộ lọc','Tự nhiên','Điện ảnh','Hổ phách','Rừng thông','Bạc','Giữ để xem trước']
};
const sidestep={
  en:'Lean left / right','zh-CN':'向左 / 向右侧身','zh-TW':'向左 / 向右側身',
  ja:'左右に身を傾ける',ko:'좌우로 기울이기',fr:'Se pencher',de:'Seitlich lehnen',
  es:'Inclinarse','pt-BR':'Inclinar o corpo',it:'Sporgiti di lato',ru:'Наклон вбок',
  pl:'Wychylenie',tr:'Yana eğil',nl:'Opzij leunen',id:'Condong ke samping',vi:'Nghiêng người'
};
export function withLooks(dict){
  for(const [key,t] of Object.entries(dict)){
    const row=names[key];
    t.levels.push(row[0]);t.aim=row[1];t.aims=row.slice(2,4);t.filter=row[4];
    t.films=row.slice(5,10);t.preview=row[10];
    t.guide.splice(1,0,[sidestep[key],'A / D']);
    t.guide.push([t.camera,'C'],[t.quality+' / '+row[0],'Q / U'],[t.filter+' / '+t.aim,'L / V']);
  }
  return dict;
}

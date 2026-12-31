// Hand control: the setting, then the captions below the camera preview.
const words={
  en:['Hand','Starting the camera','Show your hand','Make a finger gun','Drop your thumb to shoot','No access to the camera','Hand control is not available here'],
  'zh-CN':['手势','正在启动摄像头','请将手移入画面','比出手枪手势','拇指下压即开枪','无法使用摄像头','此处无法使用手势操控'],
  'zh-TW':['手勢','正在啟動攝影機','請將手移入畫面','比出手槍手勢','拇指下壓即開槍','無法使用攝影機','此處無法使用手勢操控'],
  ja:['ハンド','カメラを起動中','手を映してください','指で銃の形を作る','親指を下ろして撃つ','カメラを使用できません','ここではハンド操作を使えません'],
  ko:['손동작','카메라 시작 중','손을 보여 주세요','손가락 총 모양을 만드세요','엄지를 내리면 발사','카메라를 사용할 수 없음','여기서는 손동작을 쓸 수 없음'],
  fr:['Main','Démarrage de la caméra','Montrez votre main','Formez un pistolet','Baissez le pouce pour tirer','Caméra inaccessible','Contrôle manuel indisponible ici'],
  de:['Hand','Kamera startet','Hand zeigen','Fingerpistole formen','Daumen senken zum Schießen','Kein Zugriff auf die Kamera','Handsteuerung hier nicht verfügbar'],
  es:['Mano','Iniciando la cámara','Muestra la mano','Haz una pistola con los dedos','Baja el pulgar para disparar','Sin acceso a la cámara','Control manual no disponible aquí'],
  'pt-BR':['Mão','Iniciando a câmera','Mostre a mão','Faça uma arma com os dedos','Abaixe o polegar para atirar','Sem acesso à câmera','Controle por mão indisponível aqui'],
  it:['Mano','Avvio della fotocamera','Mostra la mano','Fai la pistola con le dita','Abbassa il pollice per sparare','Fotocamera non accessibile','Controllo a mano non disponibile qui'],
  ru:['Рука','Камера включается','Покажите руку','Сложите пальцы пистолетом','Опустите большой палец — выстрел','Нет доступа к камере','Управление рукой здесь недоступно'],
  pl:['Dłoń','Uruchamianie kamery','Pokaż dłoń','Ułóż palce w pistolet','Opuść kciuk, aby strzelić','Brak dostępu do kamery','Sterowanie dłonią jest tu niedostępne'],
  tr:['El','Kamera başlatılıyor','Elinizi gösterin','Parmaklarınızla tabanca yapın','Ateş için başparmağı indirin','Kameraya erişilemiyor','El kontrolü burada kullanılamıyor'],
  nl:['Hand','Camera start','Laat je hand zien','Maak een vingerpistool','Duim omlaag om te schieten','Geen toegang tot de camera','Handbediening is hier niet beschikbaar'],
  id:['Tangan','Menyalakan kamera','Tunjukkan tangan Anda','Bentuk pistol dengan jari','Turunkan jempol untuk menembak','Kamera tidak dapat diakses','Kontrol tangan tidak tersedia di sini'],
  vi:['Tay','Đang bật camera','Đưa tay vào khung hình','Tạo hình súng bằng ngón tay','Hạ ngón cái để bắn','Không truy cập được camera','Không dùng được điều khiển tay ở đây']
};
export function withHand(dict){
  for(const [key,t] of Object.entries(dict)){
    const [name,loading,search,pose,aim,blocked,missing]=words[key];
    t.hand={name,loading,search,pose,aim,blocked,missing};
    t.guide.push([name,'G']);
  }
  return dict;
}

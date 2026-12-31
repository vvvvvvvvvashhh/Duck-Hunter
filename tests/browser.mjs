import {chromium} from 'playwright';
import {existsSync} from 'node:fs';
import {join} from 'node:path';

export async function openBrowser(extra=[]){
  const {CHROME_PATH,ProgramFiles}=process.env;
  const x86=process.env['ProgramFiles(x86)'];
  const executablePath=[
    CHROME_PATH,
    ProgramFiles && join(ProgramFiles,'Google/Chrome/Application/chrome.exe'),
    x86 && join(x86,'Microsoft/Edge/Application/msedge.exe'),
    chromium.executablePath()
  ].find(f=>f&&existsSync(f));
  const browser=await chromium.launch({executablePath,headless:true,args:[
    '--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--disable-background-timer-throttling',
    '--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows','--disable-features=CalculateNativeWinOcclusion',
    '--force-color-profile=srgb','--no-first-run','--no-default-browser-check',...extra
  ]});
  return browser;
}
export function monitor(page){
  const errors=[];
  page.on('pageerror', e=>{console.error(e);errors.push(String(e))});
  page.on('console',m=>{
    if (m.type()==='error') errors.push(m.text());
    if (m.type()!=='debug'&&!m.text().includes('GPU stall due to ReadPixels')) console.log(m.type(),m.text().slice(-1800));
  });
  return errors;
}

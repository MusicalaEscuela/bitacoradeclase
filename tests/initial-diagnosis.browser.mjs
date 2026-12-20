import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {homedir} from 'node:os';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url);
const {chromium}=require(`${homedir()}/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright`);
const source=fs.readFileSync(new URL('../js/views/editor.view.js',import.meta.url),'utf8');
function extract(name){const start=source.indexOf(`function ${name}(`);return source.slice(start,source.indexOf('\n}',start)+2)}
const browser=await chromium.launch({headless:true,channel:'msedge'});
try{
 const page=await browser.newPage({viewport:{width:390,height:844}});
 await page.setContent('<html><meta name="viewport" content="width=device-width,initial-scale=1"><body><main style="padding:16px"><form id="bitacora-form"><div id="initial-diagnosis-form"></div><label>Clase de hoy<textarea id="daily-class"></textarea></label><button>Guardar bitácora</button></form></main></body></html>');
 for(const file of ['styles.css','layout.css','components.css','forms.css'])await page.addStyleTag({content:fs.readFileSync(new URL('../css/'+file,import.meta.url),'utf8')});
 await page.addScriptTag({content:`const DIAGNOSIS_FIELDS=[['experience','Experiencia previa'],['interests','Intereses y expectativas'],['strengths','Fortalezas y habilidades observadas'],['supportNeeds','Aspectos por acompañar o explorar'],['learningSupports','Apoyos y estrategias para aprender'],['initialGoals','Primeros objetivos']]; let draft={initialDiagnoses:{}};let isFirst=true;const student={id:'s1'};const viewRoot=document;const diagnosisHistories=new Map();const getStudentIdentity=s=>s.id;const diagnosisStudents=()=>[{id:'s1',name:'Estudiante de prueba'}];const diagnosisNeededFor=()=>isFirst;const getDraftForContext=()=>draft;const escapeHtml=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');${extract('renderDiagnosisForm')}renderDiagnosisForm(student);document.querySelector('form').addEventListener('input',e=>{if(!e.target.dataset.diagnosisField)return;draft.initialDiagnoses.s1??={};draft.initialDiagnoses.s1[e.target.dataset.diagnosisField]=e.target.value;renderDiagnosisForm(student);});`});
 await page.locator('[data-diagnosis-field="experience"]').fill('Empieza desde cero');
 await page.locator('[data-diagnosis-field="interests"]').fill('Aprender piano');
 assert.equal(await page.locator('[data-diagnosis-field="experience"]').inputValue(),'Empieza desde cero');
 assert.equal(await page.locator('#daily-class').count(),1);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 fs.mkdirSync(new URL('../output',import.meta.url),{recursive:true});
 await page.screenshot({path:fileURLToPath(new URL('../output/initial-diagnosis-mobile.png',import.meta.url)),fullPage:true});
 await page.evaluate(()=>{isFirst=false;renderDiagnosisForm(student)});
 assert.equal(await page.locator('[data-diagnosis-field]').count(),0);
 assert.equal(await page.locator('#daily-class').count(),1);
 console.log('PASS navegador móvil: campos adicionales, escritura conservada, clase habitual presente y siguientes clases normales');
}finally{await browser.close()}

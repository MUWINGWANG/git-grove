'use strict'
// Disposable history for tests and public screenshots. Never use a real working tree.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {execFileSync}=require('node:child_process')
const assert=require('node:assert/strict')
function demo(language='zh'){
 const text=(en,zh)=>language==='en'?en:zh
 const mia=text('Mia Chen','林小夏'),leo=text('Leo Reed','顾小满'),june=text('June Park','Jun')
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'grove-demo-'))
 const dir=path.join(root,'spring-garden')
 fs.mkdirSync(dir)
 const env={...process.env,HOME:root,USERPROFILE:root,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:process.platform==='win32'?'NUL':'/dev/null',GIT_AUTHOR_EMAIL:'demo@example.invalid',GIT_COMMITTER_EMAIL:'demo@example.invalid',GIT_COMMITTER_NAME:'Demo'}
 for(const k of ['GIT_DIR','GIT_WORK_TREE','GIT_INDEX_FILE','GIT_OBJECT_DIRECTORY','GIT_ALTERNATE_OBJECT_DIRECTORIES'])delete env[k]
 const git=(...args)=>execFileSync('git',['-c','core.autocrlf=false','-c','core.hooksPath='+path.join(root,'no-hooks'),...args],{cwd:dir,env,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim()
 git('init','-b','main')
 const save=(file,body)=>{const f=path.join(dir,file);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,body)}
 const ids=[]
 let tick=0
 const sign='Co-authored-by: Codex <codex@openai.com>'
 function commit(msg,author=mia,body=''){
   env.GIT_AUTHOR_NAME=author
   env.GIT_COMMITTER_DATE=env.GIT_AUTHOR_DATE=new Date(Date.UTC(2026,5,12,1,0)+tick++*710000).toISOString()
   git('add','--all')
   git('commit','--no-gpg-sign','-m',msg+(body?'\n\n'+body:'')+'\n\n'+sign)
   assert.equal(git('log','-1','--format=%B').split('\n').filter(l=>l===sign).length,1)
   ids.push(git('rev-parse','HEAD'))
   return ids.at(-1)
 }
 save('README.md',text('# Spring Garden\n\nTrack every bloom.\n','# 春日花园\n\n记录每一次花开。\n'))
 save('src/calendar.js','export function visits(days) {\n  return days.length\n}\n')
 save('src/garden.css','body {\n  background: #fafafa;\n}\n')
 commit(text('Start the garden','搭好花园首页与成长日历'))
 git('tag','v0.1.0')
 save('src/data.js',text('export const plants = ["Daisy", "Mint"]\n','export const plants = ["雏菊", "薄荷"]\n'))
 commit(text('List the plants','加入第一批植物图鉴'),june)
 git('switch','-c','feature/search')
 save('src/search.js','export const search = word => word.trim()\n')
 commit(text('Search by name','支持按植物名称搜索'),leo)
 git('switch','main')
 save('docs/guide.md',text('## Getting started\nPick a plant and log your first day.\n','## 新手指南\n先选一株植物，再记下第一天。\n'))
 commit(text('Add a quick start','补充第一次使用的引导'))
 git('merge','--no-ff','--no-commit','feature/search')
 commit(text('Merge plant search','合并图鉴搜索功能'))
 git('branch','-D','feature/search')
 save('src/banner.js',text('export const intro = "Welcome back"\n','export const intro = "欢迎回来"\n'))
 commit(text('Greet early birds','早晨打开花园时显示问候'),june)
 git('switch','-c','feature/weather')
 save('src/weather.js',text('export const rain = "Skip watering today"\n','export const rain = "雨天免浇水"\n'))
 commit(text('Add rain alerts','根据下雨情况给出浇水提醒'),leo)
 git('switch','main')
 save('docs/guide.md',text('## Getting started\nPick a plant and log your first day.\n\nCheck the forecast every day.\n','## 新手指南\n先选一株植物，再记下第一天。\n\n每天打开花园查看天气。\n'))
 commit(text('Update care tips','更新植物养护说明'),june)
 git('switch','feature/weather')
 save('src/weather.js',text('export const rain = "Skip watering today"\nexport const sunny = "Water early today"\n','export const rain = "雨天免浇水"\nexport const sunny = "清晨适合浇水"\n'))
 commit(text('Add sun care tips','增加晴天养护建议'),leo)
 git('switch','main')
 git('merge','--no-ff','--no-commit','feature/weather')
 commit(text('Merge weather tips','合并天气卡片与养护提醒'))
 git('branch','-D','feature/weather')
 git('tag','v0.4.0')
 const base=ids.at(-1)
 git('branch','feature/streak')
 git('switch','-c','incoming')
 save('src/banner.js',text('export const intro = "Good morning! Look for new leaves."\n','export const intro = "早安，来看看新叶吧"\n'))
 commit(text('Refresh greeting','改进首页问候语'),june)
 save('src/season.js',text('export const summer = ["Mint", "Bluebell"]\n','export const summer = ["薄荷", "风铃草"]\n'))
 commit(text('Add summer plants','图鉴加入夏季花草'),leo)
 git('update-ref','refs/remotes/origin/main','HEAD')
 git('switch','main');git('branch','-D','incoming')
 save('docs/spring.md',text('Late spring care notes\n','春末的养护手记\n'))
 commit(text('Add May notes','补充五月养护手记'))
 git('switch','feature/streak')
 save('src/calendar.js','export function visits(days) {\n  return new Set(days).size\n}\n')
 commit(text('Count each day once','同一天的多次打卡只算一次'))
 save('src/garden.css','body {\n  background: #f4fbf6;\n}\n\n.streak {\n  color: #167f61;\n}\n')
 save('src/calendar.js',text('export function visits(days) {\n  const unique = new Set(days)\n  return unique.size\n}\n\nexport function label(days) {\n  return "Watered " + visits(days) + " days"\n}\n','export function visits(days) {\n  const unique = new Set(days)\n  return unique.size\n}\n\nexport function label(days) {\n  return "已浇水 " + visits(days) + " 天"\n}\n'))
 save('tests/calendar.test.js','import { visits } from "../src/calendar.js"\nconsole.assert(visits([1, 1, 2]) === 2)\n')
 save(text('docs/watering.md','docs/打卡说明.md'),text('## Watering log\n\nEach day counts once, even if you water more than once.\n','## 浇水记录\n\n同一天内的浇水记录会合并显示。\n'))
 commit(text('Show watering days','在日历里显示已浇水天数'),mia,text('Count each day once, even if you water twice.','把重复的浇水记录合并，每天只计一次。'))
 return {root,dir,ids,base,save,commit,git,clean:()=>fs.rmSync(root,{recursive:true,force:true})}
}
module.exports={demo}

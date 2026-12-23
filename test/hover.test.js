'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {demo}=require('../scripts/fixture')
const {details}=require('../git')

test('悬停预览保留共同作者邮箱，原有姓名列表与提交说明不变',async t=>{
  const f=demo()
  t.after(f.clean)
  f.save('notes.md','One more entry\n')
  const id=f.commit('更新记录','Jun',[
    '补充天气说明。','','Co-authored-by: 小夏 <xia@example.invalid>',
    'Co-Authored-By: 小夏 <xia@example.invalid>',
    'Co-authored-by: 小夏 <other@example.invalid>'
  ].join('\n'))
  const info=await details(f.dir,{id})
  assert.deepEqual(info.co,['小夏','Codex'])
  assert.equal(info.body,'补充天气说明。')
  assert.deepEqual(info.coAuthors,[
    {name:'小夏',email:'xia@example.invalid'},
    {name:'小夏',email:'other@example.invalid'},
    {name:'Codex',email:'codex@openai.com'}
  ])
  assert.equal(info.githubUrl,'')
})

test('悬停预览只为可识别的 GitHub origin 构造 HTTPS 提交链接',async t=>{
  const f=demo()
  t.after(f.clean)
  const id=f.ids[0],url='https://github.com/Team-One/Garden.ui/commit/'+id
  for(const origin of [
    'https://github.com/Team-One/Garden.ui.git',
    'https://GitHub.com/Team-One/Garden.ui/',
    'git@github.com:Team-One/Garden.ui.git',
    'ssh://git@github.com:22/Team-One/Garden.ui.git'
  ]){
    f.git('config','remote.origin.url',origin)
    assert.equal((await details(f.dir,{id})).githubUrl,url)
  }
  for(const origin of [
    '/tmp/offline','https://example.invalid/Team-One/Garden.ui.git',
    'https://github.com.example.invalid/Team-One/Garden.ui',
    'https://github.com@other.invalid/Team-One/Garden.ui',
    'https://github.com/Team-One/../other',
    'https://github.com/Team-One/..',
    'https://github.com/Team-One/Garden%2Fui',
    'https://user:sample-secret@github.com/Team-One/Garden.ui.git',
    'https://github.com/Team-One/Garden.ui.git?access=sample-secret',
    'https://github.com/Team-One/Garden.ui.git#sample-secret'
  ]){
    f.git('config','remote.origin.url',origin)
    const info=await details(f.dir,{id})
    assert.equal(info.githubUrl,'')
    assert(!JSON.stringify(info).includes('sample-secret'))
  }
  assert.equal(f.git('status','--porcelain'),'')
})

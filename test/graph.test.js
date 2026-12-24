'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const {graph, displayGraph} = require('../web/graph.js')
const {filesFromRaw, chooseBase, resolvePath, history, details, fileDiff, git} = require('../git.js')

// Follow each child→parent edge across row boundaries, including unrelated rows.
// A vacant lane cannot start a line, and only a real commit can end one.
function verifyEdges(commits, layout) {
  let active = new Map()
  for (const [index,{id,parents}] of commits.entries()) {
    const {lane,lines} = layout[index]
    const incoming = lines.filter(([part])=>part===0)
    assert.equal(incoming.length, active.size, id+' incoming count')
    const next = new Map(), nodeParents = [...new Set(parents)]
    for (const [,from,to,color] of incoming) {
      const edge = active.get(from)
      assert.ok(edge, id+' unexpected lane '+from)
      assert.equal(color, edge.color, id+' changed edge color')
      assert.equal(to===lane, edge.target===id, id+' ends on the wrong commit')
    }
    for (const [,from,to,color] of lines.filter(([part])=>part===1)) {
      assert.ok(!next.has(to), id+' merged edges before their parent')
      if (from===lane) {
        assert.ok(nodeParents.length, id+' extra outgoing edge')
        next.set(to,{target:nodeParents.shift(),color})
      } else {
        const edge = active.get(from)
        assert.ok(edge && edge.target!==id, id+' unexpected pass-through')
        assert.equal(color,edge.color)
        next.set(to,edge)
      }
    }
    assert.equal(nodeParents.length,0,id+' missing parent')
    assert.equal(next.size,[...active.values()].filter(e=>e.target!==id).length+new Set(parents).size)
    active=next
  }
  assert.equal(active.size,0,'complete history has no open edges')
}

test('两个独立分支与交叉合并的可达性和泳道', () => {
  const rows = [['a','c'],['b','d','e'],['e','f'],['c','f'],['d','f'],['f']].map(([id,...parents])=>({id,parents}))
  const layout = graph(rows, 'a','b',true)
  assert.deepEqual(layout.map(r=>r.mask),[1,2,2,1,2,3])
  assert.deepEqual(layout.map(r=>r.lane),[0,1,2,0,1,0])
  assert.equal(layout.at(-1).lines.filter(l=>l[0]===1).length,0)
  // c, d and e all have f as a parent. The three edges must meet at f.
  assert.equal(layout.at(-1).lines.filter(l=>l[0]===0).length,3)
  verifyEdges(rows,layout)
})
test('首父链经过对比分支顶端时原列换色，两个引用同指一条提交时保留当前分支色',()=>{
  const rows=Array.from({length:11},(_,i)=>({id:String(i),parents:i<10?[String(i+1)]:[]}))
  const layout=graph(rows,'0','9',false)
  assert.deepEqual(layout.map(r=>r.color),[0,0,0,0,0,0,0,0,0,1,1])
  assert.deepEqual(layout[9].lines,[[0,0,0,0],[1,0,0,1]])
  assert.ok(graph(rows,'0','0',false).every(r=>r.color===0 && r.lane===0 && r.mask===3))
  verifyEdges(rows,layout)
})
test('连续两次合并各走独立路径，跨过无关节点后才收进共同父提交',()=>{
  const rows=[['a','b','c'],['c','d','e'],['e','f'],['f','d'],['b','z'],['d','z'],['z']]
    .map(([id,...parents])=>({id,parents}))
  const layout=graph(rows,'a','a',false)
  assert.deepEqual(layout.slice(0,4).map(r=>[r.lane,r.color]),[[0,0],[1,2],[2,3],[2,3]])
  assert.ok(layout[5].lines.some(([part,from,to,col])=>part===0 && from===2 && to===1 && col===3))
  verifyEdges(rows,layout)
})
test('多父合并、交错历史和无关根节点之间的每条连线均可追溯',()=>{
  const rows=[['top','a','b','c'],['a','x'],['b','y','x'],['c','y'],['other'],['x','z'],['y','z'],['z']]
    .map(([id,...parents])=>({id,parents}))
  verifyEdges(rows,graph(rows,'top','other',true))
})
test('左列历史结束后，在下一节点回收空列，独立分支不连到左列的根',()=>{
  const rows=[['a','root'],['b','next'],['root'],['next','end'],['end']]
    .map(([id,...parents])=>({id,parents}))
  const layout=graph(rows,'a','b',true)
  assert.deepEqual(layout.map(r=>r.lane),[0,1,0,0,0])
  assert.deepEqual(layout[3].lines,[[0,1,0,1],[1,0,0,1]])
  verifyEdges(rows,layout)
})
test('单线、空历史、不相关的分支',()=>{
  assert.deepEqual(graph([],'','',false),[])
  const src=[{id:'a',parents:['b']},{id:'b',parents:[]}]
  assert.deepEqual(graph(src,'a','b',false).map(r=>[r.lane,r.mask]),[[0,1],[0,3]])
  assert.deepEqual(graph(src,'a','a',false).map(r=>r.mask),[3,3])
})

// A rendered lane can be shared by several edges, but only when all of them
// lead to the exact same object. Recover destinations from the original DAG.
function verifyDisplay(commits,left,right,separated=false) {
  const layout=displayGraph(commits,left,right,separated)
  assert.deepEqual(layout.map(r=>r.mask),graph(commits,left,right,separated).map(r=>r.mask))
  let active=new Map()
  for(const [index,{id,parents}] of commits.entries()){
    const {lane,lines}=layout[index]
    const through=new Map(), next=new Map(), outgoing=[...new Set(parents)]
    for(const [,from,to] of lines.filter(([part])=>part===0)){
      assert.ok(active.has(from),id+' starts mid-air')
      const parent=active.get(from)
      active.delete(from)
      if(parent===id)assert.equal(to,lane)
      else {
        assert.notEqual(to,lane)
        assert.ok(!through.has(to))
        through.set(to,parent)
      }
    }
    assert.equal(active.size,0,id+' lost an incoming line')
    for(const [,from,to] of lines.filter(([part])=>part===1)){
      const parent=from===lane ? outgoing.shift() : through.get(from)
      assert.ok(parent,id+' starts a line without a node')
      if(from!==lane)through.delete(from)
      if(next.has(to))assert.equal(next.get(to),parent,id+' conflates distinct parents')
      next.set(to,parent)
    }
    assert.equal(through.size,0,id+' lost a pass-through line')
    assert.equal(outgoing.length,0,id+' lost a parent')
    assert.equal(new Set(next.values()).size,next.size,id+' duplicates a parent lane')
    active=next
  }
  assert.equal(active.size,0)
  return layout
}

test('显示图在同一真实父提交的线上汇合，跨过其他历史时只留一条等待线',()=>{
  const commits=[
    ['tip','style','merge1'],['merge1','merge2','a'],['a','merge2'],
    ['merge2','shared','b'],['b','shared'],['style','docs'],['docs','join'],
    ['join','base','shared'],['shared','base'],['base']
  ].map(([id,...parents])=>({id,parents}))
  const layout=verifyDisplay(commits,'tip','tip')
  assert.ok(layout[4].lines.some(([part,x,y,color])=>part===1 && x===2 && y===1 && color===4))
  for(const row of layout.slice(5,7)){
    assert.equal(row.lane,0)
    assert.deepEqual(row.lines,[[0,0,0,0],[0,1,1,2],[1,1,1,2],[1,0,0,0]])
  }
  assert.ok(layout[7].lines.some(([part,x,y,color])=>part===1 && x===0 && y===1 && color===2))
  assert.equal(layout[8].lane,1)
})
test('右侧先到共同祖先时，显示图保留主线的列和颜色',()=>{
  const commits=[['tip','l','r'],['r','base'],['l','base'],['base']]
    .map(([id,...parents])=>({id,parents}))
  const layout=verifyDisplay(commits,'tip','tip')
  assert.deepEqual(layout.at(-1),{lane:0,color:0,mask:3,lines:[[0,0,0,0]]})
})
test('显示图保持不同父提交分离，独立分支和多父合并不凭空连线',()=>{
  const commits=[['a','one','two','three'],['three','p'],['b','q'],['two','q'],
    ['one','p'],['q','root'],['p','root'],['root']].map(([id,...parents])=>({id,parents}))
  verifyDisplay(commits,'a','b',true)
  assert.deepEqual(displayGraph([],'','',false),[])
})
test('文件统计保留中文、制表符、重命名、二进制和换行',()=>{
  const f=filesFromRaw([':100644 100644 dead beef R100','old','新 a\t.md',':000000 100644 0000 fefe A','new\n.png','0\t0\t','old','新 a\t.md','-\t-\tnew\n.png',''].join('\0'))
  assert.equal(f[0].name,'新 a\t.md')
  assert.equal(f[0].old,'old')
  assert.equal(f[0].add,0)
  assert.equal(f[1].status,'A')
  assert.equal(f[1].binary,true)
})
test('默认比较远端主线，兼容只有本地 master 的项目',()=>{
 const branches=['refs/heads/main','refs/remotes/origin/main','refs/heads/feature']
 assert.equal(chooseBase(branches,branches[0]),branches[1])
 assert.equal(chooseBase(['refs/heads/master','refs/heads/topic'],'refs/heads/topic'),'refs/heads/master')
 assert.equal(chooseBase(['refs/heads/trunk'],'refs/heads/trunk'),'')
})
test('路径必须是明确的本地项目，不能把 Git 参数当作路径',async()=>{
 await assert.rejects(resolvePath('--help'))
 await assert.rejects(resolvePath('https://example.invalid/project.git'))
})

test('main markers follow actual refs and never turn a similarly named feature into main',()=>{
  const {mainReferences}=require('../web/graph')
  const branches=[
    {ref:'refs/heads/feature/main',id:'A'},
    {ref:'refs/remotes/origin/main',id:'B'},
    {ref:'refs/heads/main',id:'C'},
    {ref:'refs/tags/main',id:'D'}
  ]
  assert.deepEqual(mainReferences({branches}),[branches[2],branches[1]])
  assert.deepEqual(mainReferences({branches:[branches[0]]}),[])
  const upstream={ref:'refs/remotes/origin/release',id:'A'}
  const other={ref:'refs/remotes/origin/fix',id:'F'}
  assert.deepEqual(mainReferences({branches:[upstream,other],defaultRef:upstream.ref}),[upstream])
  assert.deepEqual(mainReferences({branches:[upstream,other]}),[])
  assert.deepEqual(mainReferences({branches:[upstream],left:{upstream:upstream.ref}}),[upstream])
  assert.deepEqual(mainReferences({branches:[{ref:'refs/heads/master',id:'M'}]}).map(r=>r.id),['M'])
})
test('a main marker colors its actual node without adding an edge or changing ancestry',()=>{
  const commits=[{id:'A',parents:['B']},{id:'B',parents:['C']},{id:'C',parents:[]}]
  const view=displayGraph(commits,'A','',false,new Set(['B','A','unrelated']))
  assert.deepEqual(view.map(n=>n.color),[0,1,1])
  assert.deepEqual(view.map(n=>n.mask),[1,1,1])
  assert.equal(view.length,commits.length)
  verifyEdges(commits,view)
})

'use strict'
// Walk the same topological order and propagate reachability in both layouts.
// The exact layout retains each edge; the display shares tracks by parent ID.
// [0, from, to, color] is boundary → row center, [1, ...] is center → boundary.
function graph(commits, left, right, separated) {
  return layoutGraph(commits,left,right,separated,false)
}
// A marker annotates an existing commit. It is never a second traversal
// root, so showing main cannot pull unrelated commits into a followed chat.
function mainReferences({branches,defaultRef,left}){
  const known=new Map(branches.map(r=>[r.ref,r]))
  const remotes=branches.filter(r=>r.ref.startsWith('refs/remotes/'))
  function named(branch){
    const matches=remotes.filter(r=>r.ref.split('/').slice(3).join('/')===branch)
    const remote=known.get('refs/remotes/origin/'+branch)||matches.find(r=>r.ref===defaultRef)||
      (matches.length===1?matches[0]:null)
    return [known.get('refs/heads/'+branch),remote].filter(Boolean)
  }
  const main=named('main')
  if(main.length)return main
  if(defaultRef&&known.has(defaultRef))return [known.get(defaultRef)]
  const master=named('master')
  if(master.length)return master
  // A checkout without origin/HEAD may only have one tracking branch.
  // Use the actual upstream name, without calling it "main".
  return remotes.length===1&&remotes[0].ref===left?.upstream?remotes:[]
}
function displayGraph(commits,left,right,separated,markers) {
  return layoutGraph(commits,left,right,separated,true,markers)
}
function layoutGraph(commits,left,right,separated,compact,markers) {
  const lanes = [], ancestry = new Map()
  if (left) ancestry.set(left,1)
  if (right) ancestry.set(right,(ancestry.get(right)||0)|2)
  if (separated && left && right && left!==right) {
    // Reserve the positions of independent tips without drawing lines above them.
    lanes.push({id:left,reserved:true},{id:right,reserved:true})
  }
  function available() {
    const index=lanes.indexOf(null)
    return index<0 ? lanes.length : index
  }
  let hue=2
  function branchColor() {
    for(let i=0;i<7;i++) {
      const color=2+(hue++-2)%7
      if(!lanes.some(edge=>edge?.color===color))return color
    }
    return 2+(hue++-2)%7
  }
  return commits.map(({id,parents})=>{
    const mask=ancestry.get(id)||0
    ancestry.delete(id)
    const lines=[]
    let lane=lanes.findIndex(edge=>edge?.id===id)
    if(lane<0)lane=available()
    // A reference can sit partway down an existing first-parent lane. Only
    // change its color at the node; the incoming segment belongs to its child.
    const color=id===left ? 0 : (id===right||markers?.has(id)) ? 1 : (lanes[lane]?.color ?? branchColor())
    // Reclaim adjacent gaps at actual nodes, never mid-edge or across other lines.
    while(lane>0 && !lanes[lane-1])lane--
    lanes.forEach((edge,i)=>{
      if(!edge)return
      const ends=edge.id===id
      if(!edge.reserved)lines.push([0,i,ends?lane:i,edge.color])
      if(ends)lanes[i]=null
    })
    const waiting=compact ? new Map() : null
    lanes.forEach((edge,i)=>{
      if(!edge || edge.reserved)return
      const segment=[1,i,i,edge.color]
      lines.push(segment)
      waiting?.set(edge.id,segment)
    })
    let first=true
    for(const parent of new Set(parents)){
      ancestry.set(parent,(ancestry.get(parent)||0)|mask)
      const existing=waiting?.get(parent)
      // Two edges may share their destination below this row only when both
      // point to the very same parent. Keep the leftmost first-parent track.
      if(existing){
        if(first && lane<existing[2]){
          lanes[existing[2]]=null
          existing[2]=lane
        }else{
          lines.push([1,lane,existing[2],first?color:existing[3]])
          first=false
          continue
        }
      }
      const target=first ? lane : available()
      const stroke=first ? color : branchColor()
      lanes[target]={id:parent,color:stroke}
      lines.push([1,lane,target,stroke])
      first=false
    }
    while(lanes.length && !lanes.at(-1))lanes.pop()
    if(compact && lanes.includes(null)){
      // A retired lane must not leave a long empty column. Shift only the
      // lower endpoints so the top of this row still meets the previous row.
      const slots=[]
      let size=0
      lanes.forEach((edge,i)=>{
        if(!edge)return
        slots[i]=size
        lanes[size++]=edge
      })
      lanes.length=size
      for(const segment of lines)if(segment[0]===1)segment[2]=slots[segment[2]]
    }
    return {lane,color,lines,mask}
  })
}
if(typeof module!=='undefined')module.exports={graph,displayGraph,mainReferences}

import AppKit
import WebKit

// Each standalone executable follows the first preferred language.
private let useChinese = Locale.Language(identifier: Locale.preferredLanguages.first ?? "en").languageCode == "zh"
private func localized(_ english: String, _ chinese: String) -> String {
    useChinese ? chinese : english
}

// All geometry is in AppKit points. A docked rail, file diff and preview share
// a rectangle that is entirely outside the Agent. Never resize the host window.
private let listWidth:CGFloat=209
private let previewWidth:CGFloat=382

enum Dock:String, CaseIterable {
    case auto,left,right,free
    var label:String {
        switch self {
        case .auto:return localized("Dock automatically", "自动选择")
        case .left:return localized("Dock left", "吸附左侧")
        case .right:return localized("Dock right", "吸附右侧")
        case .free:return localized("Float", "解除吸附，独立显示")
        }
    }
    func mode(_ requested:String)->String {
        self == .free && requested=="line" ? "list" : requested
    }
    static func near(_ point:CGPoint, window:CGRect)->Dock {
        point.x<window.midX ? .left : .right
    }
}

struct GripGesture {
    enum Result {case holding,click,drag,drop}
    let start:CGPoint
    private(set) var dragging=false
    mutating func update(_ point:CGPoint,up:Bool)->Result {
        if hypot(point.x-start.x,point.y-start.y)>=4 {dragging=true}
        if dragging {return up ? .drop : .drag}
        return up ? .click : .holding
    }
    static func hit(_ point:CGPoint,rail:CGRect,mode:String)->Bool {
        guard ["line","list","details"].contains(mode) else{return false}
        return CGRect(x:rail.minX,y:rail.maxY-32,width:mode=="line" ? 38 : 24,height:32).contains(point)
    }
}

struct Space {
    let area:CGRect
    let side:Dock
    let anchor:CGRect

    func rail(_ mode:String)->CGRect {
        let width=min(area.width,["line":38,"dialog":404,"diff":690][mode] ?? listWidth)
        let x=side == .left ? anchor.maxX-width : anchor.minX
        let clamped=min(max(area.minX,x),area.maxX-width)
        return CGRect(x:clamped,y:anchor.minY,width:width,height:anchor.height)
    }
    func layout()->PreviewLayout {
        PreviewLayout(rail:anchor,screen:area,outward:side)
    }
    // Clip each visible screen to the half-plane outside the requested
    // window edge. A monitor above the host is never a left/right dock.
    static func exact(window:CGRect,screens:[CGRect],dock:Dock,minimumWidth:CGFloat=listWidth)->Space? {
        guard dock == .left || dock == .right else{return nil}
        let left=dock == .left
        var nearest:Space?
        var distance=CGFloat.infinity
        for screen in screens {
            let y=max(screen.minY,window.minY)
            let height=min(screen.maxY,window.maxY)-y
            guard height>=220 else{continue}
            let lo=left ? screen.minX : max(screen.minX,ceil(window.maxX))
            let hi=left ? min(screen.maxX,floor(window.minX)) : screen.maxX
            let span=hi-lo
            guard span>=minimumWidth else{continue}
            let gap=left ? window.minX-hi : lo-window.maxX
            let minimum=span>=listWidth+previewWidth ? listWidth+previewWidth :
                (span>=listWidth+200 ? listWidth+200 : min(listWidth,max(minimumWidth,span-5)))
            let inset=min(max(0,5-ceil(gap)),span-minimum)
            let area=CGRect(x:left ? lo : lo+inset,y:y,width:span-inset,height:height)
            let width=min(listWidth,area.width)
            let anchor=CGRect(x:left ? area.maxX-width : area.minX,y:y,width:width,height:height)
            if gap<distance || (gap==distance && height>(nearest?.anchor.height ?? 0)) {
                nearest=Space(area:area,side:dock,anchor:anchor)
                distance=gap
            }
        }
        return nearest
    }
    // Keep every command within the actual available area. Use a slim
    // list only when there is no 209pt slot on the intended side.
    static func fit(window:CGRect,screens:[CGRect],dock:Dock)->Space? {
        if dock == .auto {
            if let full=best(window:window,screens:screens,dock:dock){return full}
            return [Dock.left,.right].compactMap{exact(window:window,screens:screens,dock:$0,minimumWidth:96)}.max{$0.area.width<$1.area.width}
        }
        return exact(window:window,screens:screens,dock:dock) ??
            exact(window:window,screens:screens,dock:dock,minimumWidth:96)
    }
    static func detached(origin:CGPoint?,screens:[CGRect],avoiding host:CGRect?)->Space? {
        let preferred=host.flatMap{fit(window:$0,screens:screens,dock:.auto)}
        if let room=safeFloating(origin:origin,screens:screens,preferred:preferred,avoiding:host){return room}
        guard let rail=preferred else{return nil}
        return floating(origin:origin,screens:[rail.area],preferred:rail,avoiding:host)
    }
    static func best(window:CGRect,screens:[CGRect],dock:Dock)->Space? {
        let left=exact(window:window,screens:screens,dock:.left)
        let right=exact(window:window,screens:screens,dock:.right)
        guard let a=left,let b=right else{return left ?? right}
        if dock == .left {return a}
        if dock == .right {return b}
        // Prefer a contiguous edge over a distant screen. Within the usual
        // 5pt gutter, prioritize the full edge, then room for the preview.
        let l=max(5,window.minX-a.anchor.maxX),r=max(5,b.anchor.minX-window.maxX)
        if l != r {return l<r ? a : b}
        if a.anchor.height != b.anchor.height {return a.anchor.height>b.anchor.height ? a : b}
        return a.area.width>=b.area.width ? a : b
    }
    // Project a drop onto each unobstructed strip. Use only for a drop or
    // initial detach: a saved floating position must not follow the host.
    static func safeFloating(origin:CGPoint?,screens:[CGRect],preferred:Space?,avoiding host:CGRect?=nil)->Space? {
        guard let first=screens.first else{return nil}
        let target=origin ?? preferred?.anchor.origin ??
            CGPoint(x:first.minX+14,y:first.maxY-min(680,first.height)-14)
        var nearest:Space?
        var distance=CGFloat.infinity
        for screen in screens {
            var areas=[screen]
            if let host=host,screen.intersects(host) {
                let block=screen.intersection(host)
                areas=[
                    CGRect(x:screen.minX,y:screen.minY,width:block.minX-screen.minX,height:screen.height),
                    CGRect(x:block.maxX,y:screen.minY,width:screen.maxX-block.maxX,height:screen.height),
                    CGRect(x:screen.minX,y:screen.minY,width:screen.width,height:block.minY-screen.minY),
                    CGRect(x:screen.minX,y:block.maxY,width:screen.width,height:screen.maxY-block.maxY)
                ]
            }
            for area in areas where area.width>=listWidth && area.height>=220 {
                let option=floating(origin:target,screens:[area],preferred:nil,avoiding:host)
                let rect=option.anchor
                let delta=hypot(rect.minX-target.x,rect.minY-target.y)
                if delta<distance || (delta==distance && rect.height>(nearest?.anchor.height ?? 0)) {
                    nearest=option
                    distance=delta
                }
            }
        }
        return nearest
    }
    static func floating(origin:CGPoint?,screens:[CGRect],preferred:Space?,avoiding host:CGRect?=nil)->Space {
        let saved=origin ?? preferred?.anchor.origin
        let screen=saved.flatMap{pt in screens.first{$0.contains(pt)}} ?? screens[0]
        let width=min(screen.width,listWidth)
        let h=min(screen.height,680)
        let target=saved ?? CGPoint(x:screen.minX+14,y:screen.maxY-h-14)
        let anchor=CGRect(x:min(max(screen.minX,target.x.rounded()),screen.maxX-width),
                          y:min(max(screen.minY,target.y.rounded()),screen.maxY-h),
                          width:width,height:h)
        // In free mode the user owns the anchor. When only the expansion
        // could hit the host, bound it to the unoccupied half of the screen.
        var safe=screen
        if let host=host,anchor.maxY>host.minY,anchor.minY<host.maxY {
            if anchor.maxX<=host.minX {
                safe.size.width=min(screen.maxX,max(host.minX.rounded(.down),anchor.maxX))-screen.minX
            } else if anchor.minX>=host.maxX {
                let x=max(screen.minX,min(host.maxX.rounded(.up),anchor.minX))
                safe.origin.x=x
                safe.size.width=screen.maxX-x
            }
        }
        return Space(area:safe,side:.free,anchor:anchor)
    }
}

struct PreviewLayout {
    let frame: CGRect
    let side: String
    let extra: Int

    init(rail: CGRect, screen: CGRect, outward:Dock) {
        let right=screen.maxX-rail.maxX
        let left=rail.minX-screen.minX
        let flip=outward == .left || (outward == .free && right<previewWidth && left>right)
        side=flip ? "left" : "right"
        let available=flip ? left : right
        // Below a usable side width, WebKit stacks the information below
        // the list inside the original 209pt instead of covering the Agent.
        extra=available<200 ? 0 : Int(min(previewWidth,available))
        let width=CGFloat(extra)
        frame=CGRect(x:rail.minX-(flip ? width : 0),y:rail.minY,width:rail.width+width,height:rail.height)
    }

    func cardArea(top:CGFloat,height:CGFloat) -> CGRect {
        guard extra>0 else{return .null}
        let width=max(0,CGFloat(extra)-13)
        let x=side=="left" ? frame.minX+13 : frame.maxX-CGFloat(extra)
        return CGRect(x:x,y:frame.maxY-top-height,width:width,height:height).intersection(frame)
    }
}

// Send changes in rail-local coordinates. Re-emit the same y when the strip
// expands in place, since WebKit may have replaced the row under the pointer.
struct RailPointer {
    private var lastY:Int?
    private var lastMode=""
    mutating func sample(at point:CGPoint, in rail:CGRect, mode:String) -> String? {
        let eligible=mode=="line" || mode=="list" || mode=="details"
        let inside=eligible && rail.contains(point)
        let y=inside ? min(Int(rail.height)-1,max(0,Int(rail.maxY-point.y))) : nil
        guard y != lastY || (y != nil && mode != lastMode) else {return nil}
        lastY=y;lastMode=mode
        return y.map(String.init) ?? "null"
    }
}

// The WKWebView may navigate only its own local route. External links are opened
// by an explicit click on a GitHub commit, never on hover or on a redirect.
func isGitHubCommit(_ url: URL) -> Bool {
    let pattern = #"^https://github\.com/[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?/(?!\.{1,2}/)[a-zA-Z0-9._-]{1,100}/commit/[0-9a-f]{40}(?:[0-9a-f]{24})?$"#
    return url.absoluteString.range(of:pattern,options:.regularExpression) != nil
}
if CommandLine.arguments.contains("--test-placement") {
    let desktop=CGRect(x:40,y:0,width:1430,height:923)
    let win=CGRect(x:650,y:4,width:210,height:901)
    let left=Space.best(window:win,screens:[desktop],dock:.left)!
    let right=Space.best(window:win,screens:[desktop],dock:.right)!
    let a=left.rail("line"), leftList=left.rail("list")
    precondition(a.minY==win.minY && a.maxY==win.maxY)
    precondition(leftList.width==209 && leftList.contains(a) && a.width==38)
    precondition(a.maxX==win.minX-5 && right.anchor.minX==win.maxX+5)
    precondition(Dock.near(CGPoint(x:645,y:900),window:win) == .left)
    precondition(Dock.near(CGPoint(x:900,y:30),window:win) == .right)
    let grip=CGPoint(x:leftList.minX+8,y:leftList.maxY-4)
    var motion=GripGesture(start:grip)
    precondition(GripGesture.hit(grip,rail:leftList,mode:"details"))
    precondition(GripGesture.hit(CGPoint(x:a.maxX-1,y:a.maxY-5),rail:a,mode:"line"))
    precondition(!GripGesture.hit(CGPoint(x:leftList.minX+24,y:leftList.maxY-4),rail:leftList,mode:"list"))
    precondition(!GripGesture.hit(CGPoint(x:grip.x,y:leftList.maxY-33),rail:leftList,mode:"list"))
    precondition(!GripGesture.hit(grip,rail:leftList,mode:"diff"))
    precondition(motion.update(CGPoint(x:grip.x+3,y:grip.y),up:false) == .holding)
    precondition(motion.update(CGPoint(x:grip.x+3,y:grip.y),up:true) == .click)
    precondition(motion.update(CGPoint(x:grip.x+4,y:grip.y),up:false) == .drag)
    precondition(motion.update(grip,up:true) == .drop,"Dragging back to the grip cannot open its menu")
    precondition(Dock.free.mode("line")=="list" && Dock.auto.mode("line")=="line")
    precondition(Dock.free.mode("details")=="details")
    let onLeft=left.layout(), onRight=right.layout()
    precondition(onLeft.extra==382 && onLeft.frame.maxX==leftList.maxX && onLeft.side=="left")
    precondition(onRight.extra==382 && onRight.frame.minX==right.anchor.minX && onRight.side=="right")
    for space in [left,right] {
        precondition(space.rail("details")==space.anchor)
        let layout=space.layout()
        precondition(layout.frame.width==591 && !layout.frame.intersects(win))
        let area=layout.cardArea(top:110,height:154)
        let sign:CGFloat=space.side == .left ? -1 : 1
        let edge=sign>0 ? space.anchor.maxX : space.anchor.minX
        let bridge=CGPoint(x:edge+3*sign,y:space.anchor.maxY-115)
        let middle=CGPoint(x:edge+120*sign,y:space.anchor.maxY-210)
        precondition(area.contains(bridge) && area.contains(middle))
        precondition(!area.contains(CGPoint(x:middle.x,y:space.anchor.maxY-109)))
        precondition(!area.contains(CGPoint(x:middle.x,y:space.anchor.maxY-265)))
        precondition(!area.contains(CGPoint(x:edge+370*sign,y:middle.y)))
    }
    var pointer=RailPointer()
    let sameSpot=CGPoint(x:a.midX,y:a.maxY-145)
    precondition(pointer.sample(at:sameSpot,in:a,mode:"line")=="145")
    precondition(pointer.sample(at:sameSpot,in:a,mode:"line")==nil)
    precondition(pointer.sample(at:sameSpot,in:leftList,mode:"list")=="145")
    precondition(pointer.sample(at:CGPoint(x:a.midX,y:a.maxY-169),in:leftList,mode:"list")=="169")
    let overDetails=CGPoint(x:leftList.minX-12,y:leftList.midY)
    precondition(pointer.sample(at:overDetails,in:leftList,mode:"details")=="null")
    precondition(pointer.sample(at:overDetails,in:leftList,mode:"details")==nil)
    let full=CGRect(x:105,y:4,width:1317,height:901)
    precondition(Space.best(window:full,screens:[desktop],dock:.auto)==nil)
    let second=CGRect(x:-1450,y:1000,width:1450,height:820)
    let west=second.offsetBy(dx:0,dy:-1000)
    let fallback=Space.best(window:full,screens:[desktop,west],dock:.auto)!
    precondition(west.contains(fallback.layout().frame) && !fallback.layout().frame.intersects(full))
    let oneSide=CGRect(x:68,y:4,width:1000,height:800)
    let opposite=Space.best(window:oneSide,screens:[second,desktop],dock:.left)!
    precondition(opposite.side == .right && desktop.contains(opposite.anchor))
    precondition(opposite.layout().extra==0 && opposite.anchor==opposite.layout().frame)
    for gap in [208,209,330,408,409,590,591,820] {
        let edge=CGRect(x:desktop.minX+CGFloat(gap),y:8,width:desktop.width-CGFloat(gap),height:880)
        let available=Space.best(window:edge,screens:[desktop],dock:.auto)
        if gap<209 {precondition(available==nil);continue}
        let layout=available!.layout()
        precondition(layout.extra<=382)
        if gap<409 {precondition(layout.extra==0)}
        if gap>=409 {precondition(layout.extra>=200)}
        precondition(!layout.frame.intersects(edge))
    }
    let released=Space.floating(origin:nil,screens:[desktop],preferred:opposite,avoiding:oneSide)
    precondition(!released.layout().frame.intersects(oneSide),"Detaching the rail must not flip the card over the Agent")
    precondition(released.layout().extra==0)
    for x in stride(from:40,through:1250,by:13) {
        let origin=CGPoint(x:CGFloat(x),y:20)
        let floating=Space.floating(origin:origin,screens:[desktop],preferred:nil,avoiding:win)
        precondition(floating.anchor.origin==origin)
        if !floating.anchor.intersects(win) {
            precondition(!floating.layout().frame.intersects(win))
            precondition(!floating.rail("diff").intersects(win))
        }
    }
    let free=Space.floating(origin:nil,screens:[desktop],preferred:left,avoiding:win)
    precondition(free.side == .free && !free.anchor.intersects(win))
    let moved=Space.floating(origin:CGPoint(x:-20,y:1015),screens:[desktop,second],preferred:nil)
    precondition(second.contains(moved.anchor) && second.contains(moved.layout().frame))
    do {
        let main=CGRect(x:41,y:0,width:1429,height:923)
        let large=CGRect(x:48,y:0,width:1317,height:923)
        let upper=CGRect(x:0,y:950,width:1500,height:850)
        let west=CGRect(x:-1440,y:25,width:1440,height:850)
        let east=CGRect(x:1470,y:0,width:1440,height:923)
        let distant=east.offsetBy(dx:1440,dy:0)
        precondition(Space.best(window:large,screens:[main],dock:.auto)==nil)
        for side:Dock in [.left,.right] {
            precondition(Space.exact(window:large,screens:[main,upper],dock:side)==nil)
        }
        precondition(Space.exact(window:large,screens:[main,west],dock:.right)==nil)
        precondition(Space.exact(window:large,screens:[east,main],dock:.left)==nil)
        let westRail=Space.exact(window:large,screens:[main,west],dock:.left)!
        precondition(westRail.anchor.maxX==west.maxX && westRail.anchor.height==850)
        let eastRail=Space.exact(window:large,screens:[distant,main,east],dock:.right)!
        precondition(eastRail.anchor.minX==east.minX && east.contains(eastRail.layout().frame))
        let across=CGRect(x:650,y:15,width:1000,height:805)
        for side:Dock in [.left,.right] {
            let match=Space.exact(window:across,screens:[distant,east,main],dock:side)!
            precondition(match.side==side && match.anchor.height==across.height)
            precondition(side == .left ? match.anchor.maxX==across.minX-5 : match.anchor.minX==across.maxX+5)
            precondition(!match.layout().frame.intersects(across))
        }
        let twoSides=CGRect(x:367,y:15,width:550,height:880)
        precondition(Space.best(window:twoSides,screens:[main],dock:.auto)?.side == .right)
        precondition(Space.exact(window:twoSides,screens:[main,west],dock:.left)?.anchor.maxX==362)
        let target=CGPoint(x:700,y:100)
        precondition(Space.safeFloating(origin:target,screens:[main],preferred:nil,avoiding:large)==nil)
        let free=Space.safeFloating(origin:target,screens:[main],preferred:nil,avoiding:twoSides)!
        precondition(free.side == .free && free.anchor.minX==twoSides.maxX && free.anchor.minY==target.y)
        precondition(!free.layout().frame.intersects(twoSides) && !free.rail("diff").intersects(twoSides))
        let empty=CGPoint(x:1123,y:75)
        precondition(Space.safeFloating(origin:empty,screens:[main],preferred:nil,avoiding:twoSides)?.anchor.origin==empty)
        let moved=Space.safeFloating(origin:target,screens:[main,upper],preferred:nil,avoiding:large)!
        precondition(upper.contains(moved.anchor) && moved.anchor.minY==upper.minY)
        for y:CGFloat in [0,523] {
            let strip=CGRect(x:48,y:y,width:1317,height:400)
            let vertical=Space.safeFloating(origin:target,screens:[main],preferred:nil,avoiding:strip)!
            precondition(vertical.anchor.height==523 && vertical.anchor.minX==target.x)
            precondition(!strip.intersects(vertical.layout().frame) && main.contains(vertical.anchor))
        }
    }
    do {
        let screen=CGRect(x:41,y:0,width:1429,height:923)
        let host=CGRect(x:48,y:0,width:1317,height:923)
        precondition(Space.fit(window:host,screens:[screen],dock:.left)==nil)
        let right=Space.fit(window:host,screens:[screen],dock:.right)!
        precondition(right.anchor.width==100 && right.anchor.minX==1370 && right.layout().extra==0)
        for mode in ["line","list","details","dialog","diff"] {
            precondition(!right.rail(mode).intersects(host))
        }
        let free=Space.detached(origin:CGPoint(x:100,y:200),screens:[screen],avoiding:host)!
        precondition(free.side == .free && free.anchor.width==100 && !free.layout().frame.intersects(host))
    }
    let path="https://github.com/project/workspace-ui/commit/"
    let id=String(repeating:"a",count:40)
    precondition(isGitHubCommit(URL(string:path+id)!))
    precondition(isGitHubCommit(URL(string:path+String(repeating:"0",count:64))!))
    for invalid in [path+id+"?x", path+id+"#a", path+id+"/notes", path+id+"b", path+"HEAD",
                    "https://github.com@example.org/a/b/commit/"+id,"http://github.com/a/b/commit/"+id,
                    "https://github.com/a/%2e%2e/commit/"+id,"https://github.com.evil.test/a/b/commit/"+id] {
        precondition(!isGitHubCommit(URL(string:invalid)!))
    }
    for offset in [CGFloat(0),-1920,1920] {
        let screen=desktop.offsetBy(dx:offset,dy:1000)
        for x in stride(from:0,through:1430,by:19) {
            let w=CGRect(x:screen.minX+CGFloat(x),y:1017,width:685,height:741)
            for dock:Dock in [.auto,.left,.right] {
                guard let space=Space.best(window:w,screens:[screen],dock:dock) else{continue}
                for mode in ["line","list","details","dialog","diff"] {
                    let rect=space.rail(mode)
                    precondition(screen.contains(rect) && !w.intersects(rect))
                }
                precondition(screen.contains(space.layout().frame) && !w.intersects(space.layout().frame))
            }
        }
    }
    print("PASS · outside Agent including free previews, snap sides, 4pt grip and click suppression, no-room fallback, multiple screens, free position and expansion, hit areas, pointer, URLs")
    exit(0)
}
// Use the original press and the coordinate carried by each event. Sampling
// the global cursor instead drops intermediate positions on quick drags.
final class Panel: NSPanel {
    var pointerChanged:(()->Void)?
    var hitGrip:((CGPoint)->Bool)?
    var gripActive:((Bool)->Void)?
    var dragGrip:((CGPoint,CGPoint,Bool)->Void)?
    var clickGrip:(()->Void)?
    private var down:NSEvent?
    private var gesture=GripGesture(start:.zero)
    var holding:Bool {down != nil}
    func cancelGrip(){
        guard holding else{return}
        down=nil
        gripActive?(false)
    }
    override func sendEvent(_ event:NSEvent){
        if event.type == .leftMouseDown {
            cancelGrip()
            let point=convertPoint(toScreen:event.locationInWindow)
            if hitGrip?(point)==true {
                gesture=GripGesture(start:point)
                down=event
                gripActive?(true)
                return
            }
        } else if holding && (event.type == .leftMouseDragged || event.type == .leftMouseUp) {
            let pt=convertPoint(toScreen:event.locationInWindow), done=event.type == .leftMouseUp
            let result=gesture.update(pt,up:done)
            if done {down=nil}
            switch result {
            case .click:clickGrip?()
            case .drag,.drop:dragGrip?(gesture.start,pt,done)
            case .holding:break
            }
            if done {gripActive?(false)}
            return
        }
        super.sendEvent(event)
        switch event.type {
        case .mouseMoved, .mouseEntered, .mouseExited: pointerChanged?()
        default: break
        }
    }
    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { false }
}

// Mouse-transparent drop indicator. The full list stays outside the host
// while moving, and the selected side changes only on mouse-up.
final class DropIndicator {
    private let chip=NSPanel(contentRect:.zero,styleMask:[.borderless,.nonactivatingPanel],backing:.buffered,defer:false)
    private let outline=NSPanel(contentRect:.zero,styleMask:[.borderless,.nonactivatingPanel],backing:.buffered,defer:false)
    private let label=NSTextField(labelWithString:"")
    private var dismiss:DispatchWorkItem?
    init(){
        for view in [chip,outline] {
            view.isOpaque=false;view.backgroundColor = .clear;view.ignoresMouseEvents=true
            view.level = .statusBar;view.hidesOnDeactivate=false
            view.animationBehavior = .none
            view.collectionBehavior=[.canJoinAllSpaces,.fullScreenAuxiliary,.ignoresCycle,.transient]
            view.contentView?.wantsLayer=true
            view.contentView?.layer?.cornerRadius=12
        }
        label.font = .systemFont(ofSize:12,weight:.semibold)
        label.textColor = .white
        chip.contentView?.addSubview(label)
        let blue=NSColor(srgbRed:0.036,green:0.41,blue:0.81,alpha:1)
        outline.contentView?.layer?.borderWidth=2
        outline.contentView?.layer?.borderColor=blue.cgColor
        outline.contentView?.layer?.backgroundColor=blue.withAlphaComponent(0.09).cgColor
        chip.contentView?.layer?.backgroundColor=blue.cgColor
    }
    func render(_ text:String,at point:CGPoint,target:CGRect?){
        dismiss?.cancel()
        if let rect=target{
            if outline.frame != rect {outline.setFrame(rect,display:true)}
            if !outline.isVisible {outline.orderFrontRegardless()}
        }else if outline.isVisible {outline.orderOut(nil)}
        // Most drag events change only the pointer position.
        if label.stringValue != text {
            label.stringValue=text;label.sizeToFit()
            label.setFrameOrigin(CGPoint(x:10,y:6))
        }
        let size=CGSize(width:label.frame.width+20,height:label.frame.height+12)
        guard let visible=NSScreen.screens.first(where:{$0.frame.contains(point)})?.visibleFrame else{return}
        let xy=CGPoint(x:max(visible.minX,min(visible.maxX-size.width,point.x+11)),
                       y:max(visible.minY,min(visible.maxY-size.height,point.y-size.height-10)))
        if chip.frame.size != size {chip.setFrame(CGRect(origin:xy,size:size),display:true)}
        else if chip.frame.origin != xy {chip.setFrameOrigin(xy)}
        if !chip.isVisible {chip.orderFrontRegardless()}
    }
    func hide(){dismiss?.cancel();chip.orderOut(nil);outline.orderOut(nil)}
    func explain(_ message:String,at point:CGPoint){
        render(message,at:point,target:nil)
        let item=DispatchWorkItem{[weak self] in self?.hide()}
        dismiss=item
        DispatchQueue.main.asyncAfter(deadline:.now()+1.5,execute:item)
    }
}
final class Surface: WKWebView {
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool {true}
}
final class Controller:NSObject, NSApplicationDelegate, WKNavigationDelegate, WKScriptMessageHandler {
    var panel:Panel!
    var web:Surface!
    var timer:Timer?
    private var lastWindowCheck:TimeInterval=0, recentClick:TimeInterval = -1
    private var movingHost=false
    private var trackedWindow:CGWindowID=kCGNullWindowID
    private var trackedOwner:pid_t=0
    var mode="line", ready=false, hovering=false, visible=false
    var retry=0
    var preview:(top:CGFloat,height:CGFloat)?
    var previewLayout:PreviewLayout?
    var rail=CGRect.zero, cardHit=CGRect.zero
    var pointerTimer:Timer?
    var dock=Dock.auto, notifiedDock=""
    var freeOrigin:CGPoint?
    var dragOrigin:CGPoint?
    var dropFailed=false
    lazy var indicator=DropIndicator()
    var agent:CGRect?
    var detailsRegions:[(CGFloat,CGFloat)]=[]
    var menuItem:NSStatusItem?
    let preferences:UserDefaults?=Bundle.main.bundleIdentifier=="local.gitgrove.companion" ?
        .standard : UserDefaults(suiteName:"local.gitgrove.companion")
    var dockExtra:Int?
    var dockDirection:String?
    var noOverlap=true
    var pointer=RailPointer()
    var pendingClose:DispatchWorkItem?
    var shotPath=ProcessInfo.processInfo.environment["GROVE_CHECK_SHOT"]
    let clients:[String:String]=[
        "com.openai.codex":"codex","com.openai.chat":"chatgpt","com.openai.chatgpt":"chatgpt",
        "com.anthropic.claudefordesktop":"claude","com.anthropic.claude":"claude",
        "com.todesktop.230313mzl4w4u92":"cursor","com.microsoft.vscode":"vscode",
        "com.microsoft.vscodeinsiders":"vscode","com.exafunction.windsurf":"windsurf",
        "com.google.antigravity":"antigravity","com.trae.app":"trae","dev.zed.zed":"zed",
        "com.apple.terminal":"terminal","com.googlecode.iterm2":"terminal","com.mitchellh.ghostty":"terminal",
        "dev.warp.warp-stable":"terminal","com.github.wez.wezterm":"terminal","net.kovidgoyal.kitty":"terminal"
    ]
    func client(_ identifier:String?)->String?{clients[(identifier ?? "").lowercased()]}
    var lastHost="",lastTitle="",terminalSelected=false,followEnabled=true
    var input=Data()
    var titleAllowed=false,accessibilityAllowed=false
    var checkedAccess:TimeInterval = -30
    // Only the private pipe to the local parent receives window metadata.
    // Never send the title to the web view or to the service's HTTP API.
    func report(_ object:[String:Any]){
        guard !check,let bytes=try? JSONSerialization.data(withJSONObject:object),bytes.count<32768 else{return}
        FileHandle.standardOutput.write(bytes+Data([10]))
    }
    func readHostData(_ bytes:Data){
        input.append(bytes)
        while let end=input.firstIndex(of:10){
            let line=Data(input.prefix(upTo:end))
            input.removeSubrange(...end)
            if let value=try? JSONSerialization.jsonObject(with:line) as? [String:Any] {
                if value["enabled"] as? Bool != nil {
                    if let next=value["enabled"] as? Bool,followEnabled != next{
                        followEnabled=next
                        lastHost="";lastTitle=""
                    }
                    terminalSelected=(value["source"] as? String=="claude-code" || value["source"] as? String=="codex") && value["kind"] as? String=="chat"
                    web.callAsyncJavaScript("window.railContext?.(context)",arguments:["context":value],in:nil,in:.page,completionHandler:nil)
                    track()
                }
            }else if let id=String(data:line,encoding:.utf8),id.count==24,id.allSatisfy({$0.isHexDigit}){
                js("window.switchGroveProject?.('\(id)')")
            }
        }
        if input.count>65536 {input.removeAll()}
    }
    func accessibleTitle(_ pid:pid_t)->String? {
        guard accessibilityAllowed else{return nil}
        let owner=AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(owner,0.035)
        var value:CFTypeRef?
        guard AXUIElementCopyAttributeValue(owner,kAXFocusedWindowAttribute as CFString,&value) == .success,
            let ref=value,CFGetTypeID(ref)==AXUIElementGetTypeID() else{return nil}
        let window=ref as! AXUIElement
        AXUIElementSetMessagingTimeout(window,0.035)
        var title:CFTypeRef?
        guard AXUIElementCopyAttributeValue(window,kAXTitleAttribute as CFString,&title) == .success else{return nil}
        return title as? String
    }
    func updateHost(_ host:String,_ owner:pid_t,_ item:[String:Any]){
        guard !check else{return}
        let now=ProcessInfo.processInfo.systemUptime
        if followEnabled && now-checkedAccess>=15 {
            titleAllowed=CGPreflightScreenCaptureAccess()
            accessibilityAllowed=AXIsProcessTrusted()
            checkedAccess=now
        }
        trackedWindow=(item[kCGWindowNumber as String] as? CGWindowID) ?? kCGNullWindowID
        trackedOwner=owner
        let number=String(trackedWindow)
        let window=host+"-"+String(owner)+"-"+number
        var title=followEnabled ? String(((item[kCGWindowName as String] as? String) ?? accessibleTitle(owner) ?? "").prefix(1024)) : ""
        if host=="terminal" && title.rangeOfCharacter(from:CharacterSet(charactersIn:"✳✻✽✶✢✴")) == nil && !title.localizedCaseInsensitiveContains("Claude Code") && !title.localizedCaseInsensitiveContains("Codex") {
            title=""
        }
        if lastHost==window && lastTitle==title{return}
        if host=="terminal"{terminalSelected=false}
        lastHost=window
        lastTitle=title
        report(["app":host,"window":number,"pid":Int(owner),"title":title,
                "permission":titleAllowed || accessibilityAllowed || !title.isEmpty])
    }
    // A keyboard shortcut can change chats without a mouse event or a
    // window move. Between geometry scans sample just the known front
    // window. Reconfirm z-order in track() before sending a changed title.
    private func titleChanged() -> Bool {
        guard followEnabled,visible,!check,dragOrigin==nil,trackedWindow != kCGNullWindowID,
              let app=NSWorkspace.shared.frontmostApplication,app.processIdentifier==trackedOwner,
              client(app.bundleIdentifier)=="codex" else{return false}
        guard let list=CGWindowListCopyWindowInfo([.optionIncludingWindow],trackedWindow) as? [[String:Any]],
              let item=list.first,item[kCGWindowOwnerPID as String] as? Int32==trackedOwner,
              item[kCGWindowIsOnscreen as String] as? Bool==true else{return true}
        guard let title=item[kCGWindowName as String] as? String else{return false}
        return title.prefix(1024) != lastTitle
    }
    func inactiveHost(){
        trackedWindow=kCGNullWindowID
        trackedOwner=0
        guard !lastHost.isEmpty else{return}
        lastHost="";lastTitle=""
        report(["active":false])
    }
    let check=CommandLine.arguments.contains("--check")
    let url:URL
    init(url:URL){self.url=url;super.init()}
    func applicationDidFinishLaunching(_ notification:Notification){
        panel=Panel(contentRect:NSRect(x:0,y:0,width:38,height:260),styleMask:[.nonactivatingPanel,.borderless],backing:.buffered,defer:false)
        panel.title="Git Grove"
        panel.isOpaque=false
        panel.backgroundColor = .clear
        panel.hasShadow=true
        panel.hidesOnDeactivate=false
        panel.isFloatingPanel=true
        panel.level = .floating
        panel.collectionBehavior=[.canJoinAllSpaces,.fullScreenAuxiliary,.ignoresCycle,.transient]
        panel.acceptsMouseMovedEvents=true
        if !check {
            dock=Dock(rawValue:preferences?.string(forKey:"dock") ?? "") ?? .auto
            if let xy=preferences?.array(forKey:"origin") as? [NSNumber],xy.count==2 {
                freeOrigin=CGPoint(x:xy[0].doubleValue,y:xy[1].doubleValue)
            }
            panel.pointerChanged={ [weak self] in self?.updatePointer() }
            panel.hitGrip={ [weak self] pt in
                guard let self=self,self.visible else{return false}
                return GripGesture.hit(pt,rail:self.rail,mode:self.mode)
            }
            panel.gripActive={ [weak self] active in self?.beginGrip(active) }
            panel.clickGrip={ [weak self] in self?.js("window.railGrip?.()") }
            panel.dragGrip={ [weak self] start,pt,done in self?.drag(start,pt,done) }
        }
        panel.animationBehavior = .none
        let config=WKWebViewConfiguration()
        config.userContentController.add(self,name:"gitGrove")
        config.preferences.javaScriptCanOpenWindowsAutomatically=false
        web=Surface(frame:panel.contentView!.bounds,configuration:config)
        web.setValue(false,forKey:"drawsBackground")
        web.underPageBackgroundColor = .clear
        web.autoresizingMask=[.width,.height]
        web.navigationDelegate=self
        if !check {
            web.addTrackingArea(NSTrackingArea(rect:.zero,options:[.activeAlways,.inVisibleRect,.mouseEnteredAndExited,.mouseMoved],owner:web,userInfo:nil))
        }
        web.wantsLayer=true
        web.layer?.isOpaque=false
        web.layer?.backgroundColor=NSColor.clear.cgColor
        web.layer?.masksToBounds=true
        web.layer?.cornerCurve = .continuous
        panel.contentView=web
        web.load(URLRequest(url:url))
        timer=Timer.scheduledTimer(withTimeInterval:0.032,repeats:true){[weak self] _ in guard let self=self else{return}
            if self.panel.holding && NSEvent.pressedMouseButtons & 1 == 0 {
                // Give a queued mouse-up one turn to finish the drop.
                DispatchQueue.main.asyncAfter(deadline:.now()+0.12){[weak self] in
                    if NSEvent.pressedMouseButtons & 1 == 0 {self?.panel.cancelGrip()}
                }
            }
            // Follow moves while the user is dragging, but do not enumerate
            // every window on every tick when the desktop is stationary.
            let moving=NSEvent.pressedMouseButtons & 1 != 0
            let now=ProcessInfo.processInfo.systemUptime
            if moving {self.recentClick=now}
            // Even a click shorter than one timer tick can switch chats.
            // Use only the age of the latest mouse-up, never its contents.
            let justClicked=self.visible && CGEventSource.secondsSinceLastEventType(.combinedSessionState,eventType:.leftMouseUp)<0.24
            let interval=justClicked ? 0.028 : (now-self.recentClick<0.50 ? 0.075 : 0.18)
            if moving || self.movingHost || now-self.lastWindowCheck>=interval || self.titleChanged() {
                self.lastWindowCheck=now
                self.track()
            } else if self.visible && !self.hovering {
                self.updatePointer()
            }
            self.movingHost=moving
        }
        timer?.tolerance=0.003
        NSWorkspace.shared.notificationCenter.addObserver(self,selector:#selector(onFocus),name:NSWorkspace.didActivateApplicationNotification,object:nil)
        if check {
            DispatchQueue.main.asyncAfter(deadline:.now()+0.5){self.diagnose()}
        } else {
            FileHandle.standardInput.readabilityHandler={h in
                let data=h.availableData
                if data.isEmpty {
                    h.readabilityHandler=nil
                    DispatchQueue.main.async{NSApp.terminate(nil)}
                } else {
                    DispatchQueue.main.async{[weak self] in self?.readHostData(data)}
                }
            }
        }
    }
    @objc func onFocus(){
        if NSEvent.pressedMouseButtons & 1 != 0 && panel.holding {return}
        panel.cancelGrip()
        track()
    }
    func beginGrip(_ active:Bool){
        panel.ignoresMouseEvents=false
        if active {
            indicator.hide()
            dragOrigin=rail.origin
            js("window.railDrag?.(true)")
        }else{
            dragOrigin=nil
            if !dropFailed {indicator.hide()}
            dropFailed=false
            js("window.railDrag?.(false)")
            pointer=RailPointer()
            hovering=true
            track()
        }
    }
    func setDock(_ destination:Dock){
        guard !check else{return}
        if let host=agent, destination == .left || destination == .right {
            if Space.fit(window:host,screens:NSScreen.screens.map{$0.visibleFrame},dock:destination)==nil {
                dropFailed=panel.holding || dragOrigin != nil
                let message = destination == .left
                    ? localized("No room on the left. Move the window right.", "左边空间不足，请向右移窗口")
                    : localized("No room on the right. Move the window left.", "右边空间不足，请向左移窗口")
                indicator.explain(message,at:NSEvent.mouseLocation)
                return
            }
        }
        if destination == .free && dock != .free && visible {
            // Detach in place, retaining the top edge under the grip.
            freeOrigin=CGPoint(x:rail.minX,y:rail.maxY-min(680,rail.height))
        }
        dock=destination
        preferences?.set(dock.rawValue,forKey:"dock")
        if menuItem != nil {showSpaceMenu(false)}
        notifiedDock=""
        track()
        if destination == .free,let saved=freeOrigin {
            preferences?.set([saved.x,saved.y],forKey:"origin")
        }
    }
    func drag(_ start:CGPoint,_ point:CGPoint,_ done:Bool){
        guard let origin=dragOrigin else{return}
        let screens=NSScreen.screens.map{$0.visibleFrame}
        if dock == .free {
            let target=CGPoint(x:origin.x+point.x-start.x,y:origin.y+point.y-start.y)
            guard let layout=Space.detached(origin:target,screens:screens,avoiding:agent) else{return}
            if done {
                freeOrigin=layout.anchor.origin
                preferences?.set([layout.anchor.minX,layout.anchor.minY],forKey:"origin")
            }else{
                // The user can see the exact footprint without a window jump
                // or losing the original event stream during the drag.
                indicator.render(localized("Float", "不吸附"),at:point,target:layout.anchor)
            }
        }else if let host=agent {
            let side=Dock.near(point,window:host)
            if done {setDock(side);return}
            let candidate=Space.fit(window:host,screens:screens,dock:side)
            let unavailable = side == .left
                ? localized("No room on the left", "左边空间不足")
                : localized("No room on the right", "右边空间不足")
            let title = candidate == nil ? unavailable : side.label
            indicator.render(title,at:point,target:candidate?.anchor)
        }
    }
    @objc func chooseDock(_ sender:NSMenuItem){
        if let value=sender.representedObject as? String,let choice=Dock(rawValue:value){setDock(choice)}
    }
    func showSpaceMenu(_ show:Bool){
        guard !check else{return}
        if !show {
            if let item=menuItem {NSStatusBar.system.removeStatusItem(item);menuItem=nil}
            return
        }
        guard menuItem==nil else{return}
        let item=NSStatusBar.system.statusItem(withLength:NSStatusItem.variableLength)
        item.button?.title="Git Grove"
        item.button?.toolTip=localized("Leave at least 96 pt beside the agent window, or 209 pt for the full list.", "请在 Agent 窗口外留出 96 点，完整列表需 209 点。")
        let menu=NSMenu()
        let info=menu.addItem(withTitle:localized("Full list 209 pt · Compact list 96 pt minimum", "完整列表需 209 点，窄栏至少 96 点"),action:nil,keyEquivalent:"")
        info.isEnabled=false
        menu.addItem(.separator())
        for choice in Dock.allCases {
            let button=menu.addItem(withTitle:choice.label,action:#selector(chooseDock(_:)),keyEquivalent:"")
            button.target=self
            button.representedObject=choice.rawValue
            button.state=dock==choice ? .on : .off
        }
        item.menu=menu
        menuItem=item
    }
    // --check drives the same web/native message path as a real hover. It never
    // opens a link. The optional snapshot contains this view only, no desktop.
    func waitFor(_ expression:String, until deadline:Date = Date().addingTimeInterval(45), then: @escaping ()->Void) {
        web.evaluateJavaScript(expression){value,_ in
            if value as? Bool == true {
                DispatchQueue.main.asyncAfter(deadline:.now()+0.15,execute:then)
            } else if Date() < deadline {
                DispatchQueue.main.asyncAfter(deadline:.now()+0.25){
                    self.waitFor(expression,until:deadline,then:then)
                }
            } else {
                print("FAIL · diagnostic timeout", expression, "ready", self.ready, "mode", self.mode)
                self.captureShot{exit(1)}
            }
        }
    }
    func diagnose(){
        let front=NSWorkspace.shared.frontmostApplication?.bundleIdentifier ?? ""
        let index=max(0,Int(ProcessInfo.processInfo.environment["GROVE_CHECK_ROW"] ?? "0") ?? 0)
        waitFor("!!document.querySelector('#git-row-\(index)') && innerHeight>0 && innerWidth===38"){
            print("ready",self.ready,"agentBounds",self.visible,"agentFocused",self.client(front) != nil,"frame",self.panel.frame)
            // A single stationary pointer over a collapsed row must suffice.
            // No synthesized pointerover is sent to the expanded list.
            self.js("""
                (() => {
                  const index=\(index), row=document.getElementById('git-row-'+index)
                  const rect=row.getBoundingClientRect()
                  window.__groveCheck={index,id:ui.data.commits[ui.view[index]].id,y:rect.top+rect.height/2}
                  window.railEnter()
                  window.railPointer(window.__groveCheck.y)
                })()
                """)
            self.waitFor("""
                document.documentElement.dataset.grove==='list' && innerWidth>=96 &&
                !!document.querySelector('#commitPreview:not([hidden]) button')
                """){
                self.inspectPreview(before:self.rail,front:front)
            }
        }
    }
    func inspectPreview(before:CGRect,front:String){
        let probe="""
        (() => {
          const {index,id,y}=window.__groveCheck
          const row=document.getElementById('git-row-'+index)?.getBoundingClientRect()
          const snapshot=document.getElementById('commitPreview')
          const card=snapshot?.getBoundingClientRect()
          const shown=selector=>{
             const box=document.querySelector(selector)?.getBoundingClientRect()
             return !!box && box.width>0 && box.height>0 && box.right>0 && box.left<innerWidth &&
                 box.bottom>0 && box.top<innerHeight
          }
          const fits=shown('#commitPreview') && card.left>=0 && card.top>=0 &&
                 card.right<=innerWidth+1 && card.bottom<=innerHeight+1
          const same=!!row && row.top<=y && y<=row.bottom && ui.data.commits[ui.view[index]]?.id===id &&
                 !!snapshot?.textContent.includes(id.slice(0,7))
          return [innerWidth,row?.left??-1,card?.width??0,card?.height??0,fits,same,
                  shown('.history') && Math.abs(document.querySelector('.history').getBoundingClientRect().width-Math.min(209,innerWidth))<2,
                  shown('.details') && ui.detail?.id===id,document.querySelectorAll('#details .file').length]
        })()
        """
        func inspect(_ value:Any?, selected:Bool)->Bool{
            guard let metrics=value as? [NSNumber],metrics.count==9 else{return false}
            let rowX=panel.frame.minX+CGFloat(metrics[1].doubleValue)
            let locked=abs(rowX-before.minX)<=2 && panel.frame.contains(before) && metrics[6].boolValue
            let outside=agent.map{!panel.frame.intersects($0)} ?? false
            print("outsideAgent",outside,"extra",dockExtra ?? -1)
            let valid=selected ? mode=="details" && metrics[7].boolValue && metrics[8].intValue>0 :
                mode=="list" && preview != nil
            print(selected ? "selection":"preview",mode,panel.frame,"listAnchored",locked,
                  "correctCommit",metrics[5].boolValue,"cardVisible",metrics[4].boolValue,"files",metrics[8].intValue)
            return valid && outside && noOverlap && locked && metrics[4].boolValue && metrics[5].boolValue
        }
        web.evaluateJavaScript(probe){value,_ in
            let passed=inspect(value,selected:false)
            let expanded=self.panel.frame
            self.captureShot{
                self.js("document.getElementById('git-row-'+window.__groveCheck.index)?.click()")
                self.waitFor("!!document.querySelector('#details .file')"){
                    self.web.evaluateJavaScript(probe){value,_ in
                        let detailed=inspect(value,selected:true) && self.panel.frame==expanded
                        self.shotPath=ProcessInfo.processInfo.environment["GROVE_CHECK_DETAIL_SHOT"]
                        self.captureShot{
                            self.js("window.railFold()")
                            DispatchQueue.main.asyncAfter(deadline:.now()+0.45){
                                let preserved=front==NSWorkspace.shared.frontmostApplication?.bundleIdentifier
                                print("end",self.mode,"focusPreserved",preserved)
                                let ok=passed && detailed && self.mode=="line" && preserved
                                print(ok ? "PASS · stationary hover, same-row click, list + card + detail, collapse" : "FAIL · native check")
                                if !ok {exit(1)}
                                NSApp.terminate(nil)
                            }
                        }
                    }
                }
            }
        }
    }
    func captureShot(_ completion:@escaping ()->Void){
        guard let path=shotPath, path.hasPrefix("/"), path.hasSuffix(".png") else{completion();return}
        shotPath=nil
        web.takeSnapshot(with:nil){image,_ in
            defer {completion()}
            guard let data=image?.tiffRepresentation,
                  let png=NSBitmapImageRep(data:data)?.representation(using:.png,properties:[:]) else {
                print("snapshot unavailable")
                return
            }
            do {
                try png.write(to:URL(fileURLWithPath:path),options:.atomic)
                print("saved WKWebView snapshot")
            } catch { print("snapshot write failed") }
        }
    }
    func js(_ s:String){web.evaluateJavaScript(s,completionHandler:nil)}
    func webView(_ webView: WKWebView,decidePolicyFor action: WKNavigationAction,decisionHandler:@escaping (WKNavigationActionPolicy)->Void){
        guard let u=action.request.url else{decisionHandler(.cancel);return}
        let local=u.scheme=="http" && u.host=="127.0.0.1" && u.port==url.port && u.path=="/rail"
        decisionHandler(local ? .allow : .cancel)
        if !local && action.navigationType == .linkActivated && action.sourceFrame.isMainFrame && isGitHubCommit(u) {
            NSWorkspace.shared.open(u)
        }
    }
    func webView(_ webView:WKWebView,didFinish navigation:WKNavigation!){
        ready=true;retry=0;lastHost="";lastTitle="";report(["ready":true]);track()
        // No transition through hide() when launched behind another app.
        if !visible {js("window.railActive?.(false)")}
    }
    func webView(_ webView:WKWebView,didFailProvisionalNavigation navigation:WKNavigation!,withError error:Error){
        retry+=1
        DispatchQueue.main.asyncAfter(deadline:.now()+Double(min(retry*2,25))){webView.load(URLRequest(url:self.url))}
    }
    func webViewWebContentProcessDidTerminate(_ webView:WKWebView){
        ready=false
        hide()
        webView.reload()
    }
    func userContentController(_ userContentController:WKUserContentController,didReceive message:WKScriptMessage){
        guard message.frameInfo.isMainFrame else{return}
        if let s=message.body as? String,["line","list","details","diff","dialog"].contains(s){
            let previous=mode
            mode=dock.mode(s)
            if mode != s {notifiedDock=""}
            if mode != "details" {detailsRegions=[]}
            if mode != "list" {clearPreview()}
            else if previous=="details" {previewLayout=nil}
            if mode=="line" && panel.isKeyWindow {panel.resignKey()}
            track()
            return
        }
        guard let args=message.body as? [String:Any] else{return}
        if let action=args["follow"] as? String {
            if action=="access" && !check {
                // Only an explicit click can open the system permission prompt.
                _=CGRequestScreenCaptureAccess()
                checkedAccess = -30
                lastHost=""
                track()
            }else if ["on","off","bind","unbind"].contains(action){report(args)}
            return
        }
        if let value=args["dock"] as? String,let choice=Dock(rawValue:value){
            setDock(choice)
            return
        }
        if let regions=args["detailsRegions"] as? [[NSNumber]] {
            detailsRegions=regions.prefix(32).compactMap { row in
                guard row.count==2,row[0].doubleValue.isFinite,row[1].doubleValue.isFinite,row[1].doubleValue>0 else{return nil}
                return (CGFloat(row[0].doubleValue),CGFloat(row[1].doubleValue))
            }
            updatePointer()
            return
        }
        guard mode=="list",let show=args["preview"] as? Bool else{return}
        pendingClose?.cancel()
        pendingClose=nil
        if show {
            guard visible,let y=args["top"] as? NSNumber,let h=args["height"] as? NSNumber,
                  y.doubleValue.isFinite,h.doubleValue.isFinite,h.doubleValue>0 else{return}
            let top=CGFloat(y.doubleValue),height=CGFloat(h.doubleValue)
            preview=(top,height)
            // Switching rows or filling in details only changes the card hit
            // area inside the same frame. Avoid enumerating all Mac windows
            // for each pointer movement. Initial expansion still checks bounds.
            if let layout=previewLayout, panel.frame == layout.frame {
                cardHit=layout.cardArea(top:top,height:height)
                updatePointer()
            } else {track()}
        } else {
            // Pointer-down and selection can be delivered as separate messages.
            // Coalesce the old hover's close with the new details frame.
            let close=DispatchWorkItem { [weak self] in
                guard let self=self,self.mode=="list" else{return}
                self.clearPreview()
                self.track()
            }
            pendingClose=close
            DispatchQueue.main.asyncAfter(deadline:.now()+0.05,execute:close)
        }
    }
    func clearPreview(){
        pendingClose?.cancel()
        pendingClose=nil
        preview=nil
        previewLayout=nil
        pointerTimer?.invalidate()
        pointerTimer=nil
        panel.ignoresMouseEvents=false
    }
    func hide(){
        if visible {
            clearPreview()
            notifiedDock=""
            dockExtra=nil
            dockDirection=nil
            visible=false
            if !check, pointer.sample(at:.zero,in:.zero,mode:"line") != nil {
                js("window.railPointer?.(null)")
            }
            hovering=false
            panel.orderOut(nil)
            js("window.railActive?.(false)")
        }
    }
    func updatePointer(){
        guard visible && !check && dragOrigin==nil else{return}
        let location=NSEvent.mouseLocation
        var now=rail.contains(location) || (preview != nil && cardHit.contains(location))
        if mode=="details",let layout=previewLayout,!now {
            now=detailsRegions.contains{layout.cardArea(top:$0.0,height:$0.1).contains(location)}
        }
        // Mouse events drive normal hover. Only a transparent area of the
        // expanded window needs polling, because it receives no mouse events.
        let passThrough=(preview != nil || mode=="details") && !now && panel.frame.contains(location)
        if panel.ignoresMouseEvents != passThrough {panel.ignoresMouseEvents=passThrough}
        if passThrough && pointerTimer==nil {
            pointerTimer=Timer.scheduledTimer(withTimeInterval:1.0/30,repeats:true){ [weak self] _ in
                self?.updatePointer()
            }
        } else if !passThrough, let timer=pointerTimer {
            timer.invalidate()
            pointerTimer=nil
        }
        var updates=""
        if hovering != now {
            hovering=now
            updates=now ? "window.railEnter?.();":"window.railExit?.();"
        }
        if let value=pointer.sample(at:location,in:rail,mode:mode) {
            updates += "window.railPointer?.(\(value))"
        }
        if !updates.isEmpty {js(updates)}
    }
    func place(_ space:Space){
        rail=space.rail(mode)
        let layout=space.layout()
        let expanded=mode=="details" || preview != nil
        let frame=expanded ? layout.frame : rail
        let placement=dock.rawValue+"/"+space.side.rawValue
        if notifiedDock != placement {
            notifiedDock=placement
            js("window.railDock?.('\(dock.rawValue)','\(space.side.rawValue)')")
        }
        if dockDirection != layout.side || dockExtra != layout.extra ||
           (expanded && previewLayout==nil) {
            dockDirection=layout.side
            dockExtra=layout.extra
            js("window.railPreviewSide?.('\(layout.side)',\(layout.extra))")
        }
        if expanded {
            previewLayout=layout
            if let preview {
                cardHit=layout.cardArea(top:preview.top,height:preview.height)
                if !check && shotPath != nil {
                    DispatchQueue.main.asyncAfter(deadline:.now()+0.4){
                        if self.visible && self.preview != nil {self.captureShot{}}
                    }
                }
            }
        }
        if let host=agent,frame.intersects(host){
            noOverlap=false
            hide()
            showSpaceMenu(true)
            return
        }
        // Clip the NSPanel's content as well as the individual web surfaces.
        // The area beyond the card must remain transparent on all desktops.
        let radius:CGFloat=mode=="line" ? 18 : 14
        if web.layer?.cornerRadius != radius {
            CATransaction.begin()
            CATransaction.setDisableActions(true)
            web.layer?.cornerRadius=radius
            CATransaction.commit()
        }
        if panel.frame != frame {
            panel.setFrame(frame,display:true,animate:false)
            panel.invalidateShadow()
        }
        if !visible{
            visible=true
            if !check {panel.orderFrontRegardless()}
            js("window.railActive?.(true)")
        }
        updatePointer()
    }
    func track(){
        guard ready else{hide();return}
        if dragOrigin != nil {return}
        let foreground=NSWorkspace.shared.frontmostApplication
        let currentClient=client(foreground?.bundleIdentifier)
        let focused=currentClient != nil
        if !focused && foreground?.processIdentifier != ProcessInfo.processInfo.processIdentifier{inactiveHost()}
        guard focused || check || dock == .free || foreground?.processIdentifier==ProcessInfo.processInfo.processIdentifier else{showSpaceMenu(false);hide();return}
        let displays=NSScreen.screens
        guard let screen0=displays.first else{hide();return}
        let screens=displays.map{$0.visibleFrame}
        // Diagnostics render offscreen against a real Agent window without taking focus.
        let owners:Set<pid_t> = focused ? [foreground!.processIdentifier] :
            Set(NSWorkspace.shared.runningApplications.filter{client($0.bundleIdentifier) != nil}.map{$0.processIdentifier})
        let list=CGWindowListCopyWindowInfo([.optionOnScreenOnly,.excludeDesktopElements], kCGNullWindowID) as? [[String:Any]] ?? []
        var rect:CGRect?
        for item in list {
            guard let owner=item[kCGWindowOwnerPID as String] as? Int32, owners.contains(owner),
                item[kCGWindowLayer as String] as? Int==0,
                let raw=item[kCGWindowBounds as String] as? [String:Any],
                let b=CGRect(dictionaryRepresentation:raw as CFDictionary),
                b.width>=315,b.height>=260 else{continue}
            if let currentClient=currentClient{updateHost(currentClient,owner,item)}
            rect=CGRect(x:b.minX,y:screen0.frame.maxY-b.maxY,width:b.width,height:b.height)
            break
        }
        if focused && rect==nil {inactiveHost()}
        agent=rect
        if currentClient=="terminal" && !terminalSelected && dock != .free && !check {
            showSpaceMenu(false);hide();return
        }
        if dock == .free {
            mode=dock.mode(mode)
            guard let layout=Space.detached(origin:freeOrigin,screens:screens,avoiding:agent) else{
                hide();showSpaceMenu(true);return
            }
            if freeOrigin==nil {freeOrigin=layout.anchor.origin}
            showSpaceMenu(false)
            place(layout)
            return
        }
        guard let w=rect else {showSpaceMenu(false);hide();return}
        guard let space=Space.fit(window:w,screens:screens,dock:dock) ?? Space.fit(window:w,screens:screens,dock:.auto) else {
            hide()
            showSpaceMenu(true)
            if check {
                print("NO SPACE · Agent fills every available side, status menu fallback")
                exit(2)
            }
            return
        }
        showSpaceMenu(false)
        place(space)
    }
}
guard let raw=ProcessInfo.processInfo.environment["GROVE_LOCAL_URL"],let url=URL(string:raw),
    url.host=="127.0.0.1",url.scheme=="http",url.path=="/rail",url.port != nil else {exit(64)}
let app=NSApplication.shared
let ctl=Controller(url:url)
app.setActivationPolicy(.accessory)
app.delegate=ctl
app.run()

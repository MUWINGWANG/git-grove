// Check unmodified screenshots. A white background with a rounded outline
// has opaque corners and must fail, even on a white desktop.
import AppKit

guard CommandLine.arguments.count>1 else {exit(64)}
for path in CommandLine.arguments.dropFirst() {
    let file=URL(fileURLWithPath:path)
    let data=try Data(contentsOf:file)
    guard let pixels=NSBitmapImageRep(data:data) else{exit(1)}
    let w=pixels.pixelsWide,h=pixels.pixelsHigh
    let alpha={ (x:Int,y:Int) -> CGFloat in
        pixels.colorAt(x:x,y:y)?.alphaComponent ?? -1
    }
    let corners=[alpha(0,0),alpha(w-1,0),alpha(0,h-1),alpha(w-1,h-1)]
    if !corners.allSatisfy({$0==0}) {
        print("FAIL",file.lastPathComponent,"opaque outer corners",corners)
        exit(1)
    }
    // A card must leave transparent space above or below. Also require
    // a continuous opaque interior on the other edge, where the rail is.
    // The side card is inset 13pt from the outer edge. Sample inside the
    // actual fill on both 1x and Retina screens.
    let inset=min(w/2,48)
    let left=(12..<(h-12)).map{alpha(inset,$0)}
    let right=(12..<(h-12)).map{alpha(w-inset-1,$0)}
    let railLeft=left.allSatisfy{$0>0.96}
    let railRight=right.allSatisfy{$0>0.96}
    guard railLeft || railRight else{print("FAIL",file.lastPathComponent,"missing rail");exit(1)}
    if file.lastPathComponent.contains("wide-") {
        let card=railLeft ? right:left
        let clear=card.filter{$0==0}.count
        guard clear>24,card.contains(where:{$0>0.95}) else{
            print("FAIL",file.lastPathComponent,"card and empty space must both exist");exit(1)
        }
        print("PASS",file.lastPathComponent,"transparent rows outside card",clear)
    }
    print("PASS",file.lastPathComponent,"corner opacity",corners)
}

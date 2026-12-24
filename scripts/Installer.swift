// Draw both Finder resolutions in points so the installation guide stays sharp.
import AppKit

let version = CommandLine.arguments[1]
let output = CommandLine.arguments[2]
let art = NSImage(contentsOfFile: CommandLine.arguments[3])!
let w = 620, h = 380
func ink(_ hex: Int) -> NSColor {
    NSColor(srgbRed: CGFloat(hex >> 16) / 255, green: CGFloat((hex >> 8) & 255) / 255,
            blue: CGFloat(hex & 255) / 255, alpha: 1)
}
func label(_ text: String, _ top: CGFloat, _ size: CGFloat, _ weight: NSFont.Weight, _ color: Int) {
    let font = NSFont.systemFont(ofSize: size, weight: weight)
    let rounded = font.fontDescriptor.withDesign(.rounded) ?? font.fontDescriptor
    let line = NSAttributedString(string: text, attributes: [
        .font: NSFont(descriptor: rounded, size: size) ?? font, .foregroundColor: ink(color)])
    line.draw(at: CGPoint(x: (620 - line.size().width) / 2, y: 380 - top - line.size().height))
}
func point(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: x, y: 380-y) }
func stroke(_ path: NSBezierPath, _ color: Int, _ width: CGFloat) {
    ink(color).setStroke()
    path.lineCapStyle = .round
    path.lineJoinStyle = .round
    path.lineWidth = width
    path.stroke()
}
func dot(_ x: CGFloat, _ y: CGFloat, _ radius: CGFloat, _ color: Int) {
    ink(color).setFill()
    NSBezierPath(ovalIn: CGRect(x: x-radius, y: 380-y-radius, width: 2*radius, height: 2*radius)).fill()
}
for scale in [1, 2] {
    let image = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: w*scale, pixelsHigh: h*scale,
        bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
        colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: image)!
    NSGraphicsContext.current!.cgContext.scaleBy(x: CGFloat(scale), y: CGFloat(scale))
    let bounds = CGRect(x: 0, y: 0, width: w, height: h)
    NSGraphicsContext.current!.imageInterpolation = .high
    art.draw(in: bounds)
    label("Git Grove", 30, 38, .heavy, 0x123f35)
    label("Drag Git Grove to Applications", 84, 15, .medium, 0x315349)
    let arrow = NSBezierPath()
    arrow.move(to: point(276, 180))
    arrow.line(to: point(364, 180))
    arrow.move(to: point(345, 164))
    arrow.line(to: point(364, 180))
    arrow.line(to: point(345, 196))
    stroke(arrow, 0x11664f, 6)
    dot(257, 180, 5, 0xf69a41)
    dot(242, 180, 3, 0xf69a41)
    label("v" + version + "   ·   Apple silicon", 220, 12, .semibold, 0x345d51)
    NSGraphicsContext.restoreGraphicsState()
    image.size = bounds.size
    try image.tiffRepresentation!.write(to: URL(fileURLWithPath: output + "/guide-\(scale).tiff"))
}

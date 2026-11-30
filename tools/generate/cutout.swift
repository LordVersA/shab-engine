// Cut the main object out of a photo with macOS's own Vision model (no download, no licence): swift tools/generate/cutout.swift <in> <out.png>
import Vision
import CoreImage
let a = CommandLine.arguments, src = CIImage(contentsOf: URL(fileURLWithPath: a[1]), options: [.applyOrientationProperty: true])!
let req = VNGenerateForegroundInstanceMaskRequest(), h = VNImageRequestHandler(ciImage: src)
try h.perform([req])
guard let r = req.results?.first else { print("no object found"); exit(1) }
// the largest object only, cropped to it
func area(_ i: Int) -> Int { let m = try! r.generateScaledMaskForImage(forInstances: [i], from: h); CVPixelBufferLockBaseAddress(m, .readOnly); defer { CVPixelBufferUnlockBaseAddress(m, .readOnly) }
  let p = CVPixelBufferGetBaseAddress(m)!.assumingMemoryBound(to: Float32.self), n = CVPixelBufferGetBytesPerRow(m) / 4 * CVPixelBufferGetHeight(m); return (0..<n).reduce(0) { $0 + (p[$1] > 0.5 ? 1 : 0) } }
let best = r.allInstances.max { area($0) < area($1) }!
let out = CIImage(cvPixelBuffer: try r.generateMaskedImage(ofInstances: [best], from: h, croppedToInstancesExtent: true))
try CIContext().writePNGRepresentation(of: out, to: URL(fileURLWithPath: a[2]), format: .RGBA8, colorSpace: CGColorSpace(name: CGColorSpace.sRGB)!)
print("\(r.allInstances.count) object(s), kept \(Int(out.extent.width)) x \(Int(out.extent.height))")

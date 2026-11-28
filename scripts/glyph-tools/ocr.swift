import Foundation
import Vision
import AppKit
let dir = CommandLine.arguments[1]
var result: [String: String] = [:]
let files = try FileManager.default.contentsOfDirectory(atPath: dir).filter{ $0.hasSuffix(".png") }
for f in files {
  let url = URL(fileURLWithPath: dir).appendingPathComponent(f)
  guard let img = NSImage(contentsOf: url), let cg = img.cgImage(forProposedRect: nil, context: nil, hints: nil) else { continue }
  let req = VNRecognizeTextRequest()
  req.recognitionLevel = .accurate
  req.usesLanguageCorrection = false
  req.minimumTextHeight = 0
  let h = VNImageRequestHandler(cgImage: cg, options: [:])
  try? h.perform([req])
  let txt = (req.results ?? []).compactMap{ $0.topCandidates(1).first?.string }.joined(separator: " ")
  result[String(f.dropLast(4))] = txt
}
let data = try JSONSerialization.data(withJSONObject: result, options: [.prettyPrinted, .sortedKeys])
FileManager.default.createFile(atPath: CommandLine.arguments[2], contents: data)
print(result.count)

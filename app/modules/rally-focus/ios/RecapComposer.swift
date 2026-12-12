import Foundation
import AVFoundation
import UIKit
import QuartzCore
import ExpoModulesCore

// MARK: - input records (mirror RecapInput / RecapPlan in index.ts and src/layout.ts)

struct RectRecord: Record {
  @Field var x: Double = 0
  @Field var y: Double = 0
  @Field var width: Double = 0
  @Field var height: Double = 0
  var cg: CGRect { CGRect(x: x, y: y, width: width, height: height) }
}

struct GridRecord: Record {
  @Field var cols: Int = 1
  @Field var rows: Int = 1
  @Field var tiles: [RectRecord] = []
  @Field var empty: [RectRecord] = []
}

struct TimingRecord: Record {
  @Field var mainSeconds: Double = 0
  @Field var timeScale: Double = 1
  @Field var freezeStart: Double = 0
  @Field var endCardStart: Double = 0
  @Field var totalSeconds: Double = 0
}

struct RecapPlanRecord: Record {
  @Field var width: Double = 1080
  @Field var height: Double = 1920
  @Field var fps: Int = 30
  @Field var grid: GridRecord = GridRecord()
  @Field var timing: TimingRecord = TimingRecord()
  @Field var hookSeconds: Double = 0.8
  @Field var clockLabels: [String] = []
}

struct RecapTileRecord: Record {
  @Field var name: String = ""
  @Field var frames: Int = 0
  @Field var clipUris: [String] = []
  @Field var goal: String = ""
  @Field var completedGoal: Bool = false
}

struct RecapInputRecord: Record {
  @Field var tiles: [RecapTileRecord] = []
  @Field var hook: String = ""
  @Field var focusSeconds: Double = 0
  @Field var endCardLines: [String] = []
  @Field var offCameraCount: Int? = nil
}

enum RecapError: Error, CustomStringConvertible {
  case badUri(String), noVideo(String), exportFailed(String)
  var description: String {
    switch self {
    case .badUri(let s): return "Not a local file URI: \(s)"
    case .noVideo(let s): return "No video track in \(s)"
    case .exportFailed(let s): return "Export failed: \(s)"
    }
  }
}

// MARK: - palette (BUILD_SPEC §3)

private enum Palette {
  static let charcoal = UIColor(red: 0x1C / 255, green: 0x1D / 255, blue: 0x1B / 255, alpha: 1)
  static let charcoal2 = UIColor(red: 0x23 / 255, green: 0x24 / 255, blue: 0x21 / 255, alpha: 1)
  static let paper = UIColor(red: 0xF4 / 255, green: 0xF1 / 255, blue: 0xEA / 255, alpha: 1)
  static let sage = UIColor(red: 0xB9 / 255, green: 0xD0 / 255, blue: 0xBE / 255, alpha: 1)
  static let brass = UIColor(red: 0xB8 / 255, green: 0x86 / 255, blue: 0x4B / 255, alpha: 1)
  static let muted = UIColor(red: 0x9A / 255, green: 0x98 / 255, blue: 0x8F / 255, alpha: 1)

  static func serif(_ size: CGFloat) -> UIFont {
    if let f = UIFont(name: "InstrumentSerif-Regular", size: size) { return f }
    let base = UIFont.systemFont(ofSize: size, weight: .regular)
    if let d = base.fontDescriptor.withDesign(.serif) { return UIFont(descriptor: d, size: size) }
    return base
  }
  static func sans(_ size: CGFloat, _ weight: UIFont.Weight = .medium) -> UIFont {
    UIFont.systemFont(ofSize: size, weight: weight)
  }
}

// MARK: - composer

enum RecapComposer {
  static func compose(_ input: RecapInputRecord, _ plan: RecapPlanRecord) async throws -> [String: Any] {
    let fps = Int32(plan.fps)
    let frame = CMTime(value: 1, timescale: fps)
    let t = plan.timing
    let render = CGSize(width: plan.width, height: plan.height)
    let total = CMTime(seconds: t.totalSeconds, preferredTimescale: 600)

    let comp = AVMutableComposition()
    var layerInstructions: [AVMutableVideoCompositionLayerInstruction] = []
    let longest = input.tiles.map(\.frames).max() ?? 1

    for (idx, tile) in input.tiles.enumerated() {
      guard let track = comp.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid) else { continue }

      // Everyone's session ends together, so align clip ENDS: late joiners start later.
      let lead = CMTime(value: Int64(max(0, longest - tile.frames)), timescale: fps)
      if lead > .zero { track.insertEmptyTimeRange(CMTimeRange(start: .zero, duration: lead)) }

      var cursor = lead
      var natural = CGSize(width: TimelapseRecorder.outWidth, height: TimelapseRecorder.outHeight)
      for uri in tile.clipUris {
        guard let url = URL(string: uri), url.isFileURL else { throw RecapError.badUri(uri) }
        let asset = AVURLAsset(url: url)
        guard let src = try await asset.loadTracks(withMediaType: .video).first else { throw RecapError.noVideo(uri) }
        let dur = try await asset.load(.duration)
        natural = try await src.load(.naturalSize)
        try track.insertTimeRange(CMTimeRange(start: .zero, duration: dur), of: src, at: cursor)
        cursor = cursor + dur
      }
      guard cursor > lead else { continue }

      // Retime everyone by the same factor so the grid stays on one clock.
      let scaled = CMTimeMultiplyByFloat64(cursor, multiplier: t.timeScale)
      track.scaleTimeRange(CMTimeRange(start: .zero, duration: cursor), toDuration: scaled)

      // Freeze: stretch the last frame across the freeze + end card.
      let lastStart = scaled - frame
      if lastStart > .zero, total > scaled {
        track.scaleTimeRange(CMTimeRange(start: lastStart, duration: frame), toDuration: frame + (total - scaled))
      }

      let li = AVMutableVideoCompositionLayerInstruction(assetTrack: track)
      let rect = plan.grid.tiles[idx].cg
      let (transform, crop) = aspectFill(source: natural, into: rect)
      li.setCropRectangle(crop, at: .zero)
      li.setTransform(transform, at: .zero)
      layerInstructions.append(li)
    }

    let instruction = AVMutableVideoCompositionInstruction()
    instruction.timeRange = CMTimeRange(start: .zero, duration: total)
    instruction.layerInstructions = layerInstructions
    instruction.backgroundColor = Palette.charcoal.cgColor

    let vc = AVMutableVideoComposition()
    vc.renderSize = render
    vc.frameDuration = frame
    vc.instructions = [instruction]

    let (parent, videoLayer) = overlays(input, plan)
    vc.animationTool = AVVideoCompositionCoreAnimationTool(postProcessingAsVideoLayer: videoLayer, in: parent)

    let out = FileManager.default.temporaryDirectory.appendingPathComponent("rally-recap-\(UUID().uuidString).mp4")
    guard let export = AVAssetExportSession(asset: comp, presetName: AVAssetExportPresetHighestQuality) else {
      throw RecapError.exportFailed("could not create export session")
    }
    export.videoComposition = vc
    export.outputURL = out
    export.outputFileType = .mp4
    export.timeRange = CMTimeRange(start: .zero, duration: total)
    export.shouldOptimizeForNetworkUse = true

    await withCheckedContinuation { (c: CheckedContinuation<Void, Never>) in
      export.exportAsynchronously { c.resume() }
    }
    guard export.status == .completed else {
      throw RecapError.exportFailed(export.error?.localizedDescription ?? "status \(export.status.rawValue)")
    }
    return ["fileUri": out.absoluteString, "durationSeconds": t.totalSeconds]
  }

  /// Transform + crop that scales `source` to cover `rect` and centres it.
  static func aspectFill(source: CGSize, into rect: CGRect) -> (CGAffineTransform, CGRect) {
    let s = max(rect.width / source.width, rect.height / source.height)
    let cropSize = CGSize(width: rect.width / s, height: rect.height / s)
    let crop = CGRect(x: (source.width - cropSize.width) / 2, y: (source.height - cropSize.height) / 2,
                      width: cropSize.width, height: cropSize.height)
    let tf = CGAffineTransform(scaleX: s, y: s)
      .concatenating(CGAffineTransform(translationX: rect.minX - crop.minX * s, y: rect.minY - crop.minY * s))
    return (tf, crop)
  }

  // MARK: overlays

  private static func overlays(_ input: RecapInputRecord, _ plan: RecapPlanRecord) -> (CALayer, CALayer) {
    let size = CGSize(width: plan.width, height: plan.height)
    let t = plan.timing
    let parent = CALayer()
    parent.frame = CGRect(origin: .zero, size: size)
    parent.isGeometryFlipped = true // y-down, same coordinates as the plan
    let video = CALayer()
    video.frame = parent.frame
    parent.addSublayer(video)

    // Empty cells (3 or 5 people): room stats instead of a hole.
    for cell in plan.grid.empty {
      let box = CALayer()
      box.frame = cell.cg
      box.backgroundColor = Palette.charcoal2.cgColor
      parent.addSublayer(box)
      let first = input.endCardLines.first ?? ""
      box.addSublayer(text(first, font: Palette.serif(44), color: Palette.paper,
                           frame: cell.cg.insetBy(dx: 40, dy: 0).offsetBy(dx: -cell.cg.minX, dy: -cell.cg.minY)
                             .with(height: 120, centeredIn: cell.cg.height)))
    }

    // Name labels on each tile.
    for (i, tile) in input.tiles.enumerated() {
      let r = plan.grid.tiles[i].cg
      let label = text(tile.name, font: Palette.sans(30, .semibold), color: Palette.paper,
                       frame: CGRect(x: r.minX + 28, y: r.minY + 28, width: r.width - 56, height: 44), align: .left)
      label.shadowOpacity = 0.6; label.shadowRadius = 6; label.shadowOffset = .zero
      parent.addSublayer(label)
    }

    // Running clock badge at the centre of the grid (lower third for one person).
    let badgeW: CGFloat = 340, badgeH: CGFloat = 116
    let centre = input.tiles.count == 1 ? CGPoint(x: size.width / 2, y: size.height * 0.78)
                                        : CGPoint(x: size.width / 2, y: size.height / 2)
    let badge = CALayer()
    badge.frame = CGRect(x: centre.x - badgeW / 2, y: centre.y - badgeH / 2, width: badgeW, height: badgeH)
    badge.backgroundColor = Palette.charcoal.withAlphaComponent(0.88).cgColor
    badge.cornerRadius = badgeH / 2
    parent.addSublayer(badge)
    let clock = CALayer()
    clock.frame = badge.bounds
    clock.contentsGravity = .center
    let images: [CGImage] = plan.clockLabels.compactMap { clockImage($0, size: badge.bounds.size) }
    clock.contents = images.last
    if images.count > 1 {
      let anim = CAKeyframeAnimation(keyPath: "contents")
      anim.values = images
      anim.calculationMode = .discrete
      anim.beginTime = AVCoreAnimationBeginTimeAtZero
      anim.duration = t.mainSeconds
      anim.isRemovedOnCompletion = false
      anim.fillMode = .both
      clock.add(anim, forKey: "clock")
    }
    badge.addSublayer(clock)
    fade(badge, from: 1, to: 0, at: t.freezeStart, duration: 0.25)

    // Hook text over the opening.
    let hookBox = CALayer()
    hookBox.frame = CGRect(x: 60, y: size.height * 0.36, width: size.width - 120, height: 260)
    hookBox.backgroundColor = Palette.charcoal.withAlphaComponent(0.82).cgColor
    hookBox.cornerRadius = 36
    hookBox.addSublayer(text(input.hook, font: Palette.serif(78), color: Palette.paper,
                             frame: hookBox.bounds.insetBy(dx: 36, dy: 30), wrapped: true))
    hookBox.opacity = 0
    show(hookBox, from: 0, until: plan.hookSeconds)
    parent.addSublayer(hookBox)

    // Freeze: each tile's goal + Done / Not yet.
    for (i, tile) in input.tiles.enumerated() {
      let r = plan.grid.tiles[i].cg
      let panelH = min(r.height * 0.5, 300)
      let panel = CALayer()
      panel.frame = CGRect(x: r.minX, y: r.maxY - panelH, width: r.width, height: panelH)
      panel.backgroundColor = Palette.charcoal.withAlphaComponent(0.86).cgColor
      let pad: CGFloat = 28
      let status = tile.completedGoal ? "Done" : "Not yet"
      let statusColor = tile.completedGoal ? Palette.sage : Palette.muted
      if tile.completedGoal {
        panel.addSublayer(checkmark(at: CGPoint(x: pad, y: pad + 4), color: statusColor))
      }
      panel.addSublayer(text(status, font: Palette.sans(28, .semibold), color: statusColor,
                             frame: CGRect(x: pad + (tile.completedGoal ? 44 : 0), y: pad, width: r.width - pad * 2, height: 40), align: .left))
      panel.addSublayer(text(tile.goal.isEmpty ? "Focused" : tile.goal, font: Palette.serif(r.width > 600 ? 56 : 40),
                             color: Palette.paper,
                             frame: CGRect(x: pad, y: pad + 52, width: r.width - pad * 2, height: panelH - pad * 2 - 52),
                             align: .left, wrapped: true))
      panel.opacity = 0
      show(panel, from: t.freezeStart, until: t.totalSeconds + 1)
      slideUp(panel, by: 40, at: t.freezeStart)
      parent.addSublayer(panel)
    }

    // End card.
    let end = CALayer()
    end.frame = parent.frame
    end.backgroundColor = Palette.charcoal.cgColor
    var y = size.height * 0.34
    for (i, line) in input.endCardLines.enumerated() {
      let isFirst = i == 0
      let l = text(line, font: isFirst ? Palette.serif(96) : Palette.sans(40, .regular),
                   color: isFirst ? Palette.paper : Palette.muted,
                   frame: CGRect(x: 60, y: y, width: size.width - 120, height: isFirst ? 120 : 56))
      end.addSublayer(l)
      y += isFirst ? 150 : 70
    }
    if let off = input.offCameraCount, off > 0, !input.endCardLines.contains(where: { $0.contains("off-camera") }) {
      end.addSublayer(text("+\(off) studying off-camera", font: Palette.sans(36, .regular), color: Palette.muted,
                           frame: CGRect(x: 60, y: y, width: size.width - 120, height: 52)))
    }
    end.addSublayer(text("Rally", font: Palette.serif(64), color: Palette.brass,
                         frame: CGRect(x: 60, y: size.height - 220, width: size.width - 120, height: 80)))
    end.opacity = 0
    show(end, from: t.endCardStart, until: t.totalSeconds + 1)
    parent.addSublayer(end)

    return (parent, video)
  }

  // MARK: layer helpers

  private static func text(_ s: String, font: UIFont, color: UIColor, frame: CGRect,
                           align: CATextLayerAlignmentMode = .center, wrapped: Bool = false) -> CATextLayer {
    let l = CATextLayer()
    l.frame = frame
    l.string = NSAttributedString(string: s, attributes: [.font: font, .foregroundColor: color])
    l.alignmentMode = align
    l.isWrapped = wrapped
    l.truncationMode = .end
    l.contentsScale = 1
    return l
  }

  private static func clockImage(_ label: String, size: CGSize) -> CGImage? {
    let fmt = UIGraphicsImageRendererFormat()
    fmt.scale = 1
    let img = UIGraphicsImageRenderer(size: size, format: fmt).image { _ in
      let p = NSMutableParagraphStyle(); p.alignment = .center
      let attrs: [NSAttributedString.Key: Any] = [.font: Palette.serif(84), .foregroundColor: Palette.paper, .paragraphStyle: p]
      let h = (label as NSString).size(withAttributes: attrs).height
      (label as NSString).draw(in: CGRect(x: 0, y: (size.height - h) / 2, width: size.width, height: h), withAttributes: attrs)
    }
    return img.cgImage
  }

  private static func checkmark(at origin: CGPoint, color: UIColor) -> CAShapeLayer {
    let path = UIBezierPath()
    path.move(to: CGPoint(x: 4, y: 18)); path.addLine(to: CGPoint(x: 13, y: 27)); path.addLine(to: CGPoint(x: 32, y: 6))
    let l = CAShapeLayer()
    l.frame = CGRect(origin: origin, size: CGSize(width: 36, height: 32))
    l.path = path.cgPath
    l.strokeColor = color.cgColor
    l.fillColor = UIColor.clear.cgColor
    l.lineWidth = 5; l.lineCap = .round; l.lineJoin = .round
    return l
  }

  private static func begin(_ t: Double) -> CFTimeInterval { t <= 0 ? AVCoreAnimationBeginTimeAtZero : t }

  /// Opacity 0 -> 1 at `from`, back to 0 at `until` (0.25 s fades).
  private static func show(_ layer: CALayer, from: Double, until: Double) {
    let a = CAKeyframeAnimation(keyPath: "opacity")
    let span = max(until - from, 0.6)
    let fadeFrac = min(0.25 / span, 0.4)
    a.values = from <= 0 ? [1, 1, 0] : [0, 1, 1, 0]
    a.keyTimes = from <= 0 ? [0, NSNumber(value: 1 - fadeFrac), 1] : [0, NSNumber(value: fadeFrac), NSNumber(value: 1 - fadeFrac), 1]
    a.beginTime = begin(from)
    a.duration = span
    a.isRemovedOnCompletion = false
    a.fillMode = .forwards
    layer.add(a, forKey: "show")
  }

  private static func fade(_ layer: CALayer, from: Float, to: Float, at: Double, duration: Double) {
    let a = CABasicAnimation(keyPath: "opacity")
    a.fromValue = from; a.toValue = to
    a.beginTime = begin(at); a.duration = duration
    a.isRemovedOnCompletion = false; a.fillMode = .forwards
    layer.add(a, forKey: "fade")
  }

  private static func slideUp(_ layer: CALayer, by dy: CGFloat, at: Double) {
    let a = CABasicAnimation(keyPath: "position.y")
    a.fromValue = layer.position.y + dy; a.toValue = layer.position.y
    a.beginTime = begin(at); a.duration = 0.35
    a.timingFunction = CAMediaTimingFunction(name: .easeOut)
    a.isRemovedOnCompletion = false; a.fillMode = .both
    layer.add(a, forKey: "slide")
  }
}

private extension CGRect {
  /// Same x/width, given height, vertically centred in a container of `containerHeight`.
  func with(height h: CGFloat, centeredIn containerHeight: CGFloat) -> CGRect {
    CGRect(x: minX, y: (containerHeight - h) / 2, width: width, height: h)
  }
}

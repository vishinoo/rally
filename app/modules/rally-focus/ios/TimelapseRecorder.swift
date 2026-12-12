import Foundation
import AVFoundation
import UIKit

enum CaptureError: Error, CustomStringConvertible {
  case noCamera, cannotAddInput, cannotAddOutput, alreadyCapturing, notCapturing, writer(String)
  var description: String {
    switch self {
    case .noCamera: return "No front camera"
    case .cannotAddInput: return "Could not open the front camera"
    case .cannotAddOutput: return "Could not attach the frame output"
    case .alreadyCapturing: return "A timelapse is already recording"
    case .notCapturing: return "No timelapse is recording"
    case .writer(let s): return "Video writer failed: \(s)"
    }
  }
}

/// Front-camera timelapse. Keeps one frame every `interval` seconds and appends it to an mp4
/// at 30 fps, so the file on disk is already the timelapse (frame i shown at i/30 s).
/// While Rally is in the background the camera can't run; on return the gap is filled with
/// grey "stepped away" frames so every clip stays in step with the shared session clock.
final class TimelapseRecorder: NSObject, AVCaptureVideoDataOutputSampleBufferDelegate {
  static let shared = TimelapseRecorder()

  static let outWidth = 720
  static let outHeight = 960
  static let fps: Int32 = 30

  let session = AVCaptureSession()
  private let queue = DispatchQueue(label: "rally.timelapse")
  private let output = AVCaptureVideoDataOutput()
  private var configured = false
  private var previewUsers = 0

  // recording state (touched only on `queue`)
  private var writer: AVAssetWriter?
  private var input: AVAssetWriterInput?
  private var adaptor: AVAssetWriterInputPixelBufferAdaptor?
  private var interval: TimeInterval = 5
  private var lastKept: Date?
  private var frames: Int64 = 0
  private var awayFrames: Int64 = 0
  private var fileURL: URL?
  private var backgroundedAt: Date?
  private lazy var awayBuffer: CVPixelBuffer? = Self.solidBuffer(r: 0x2E, g: 0x2F, b: 0x2B)

  var isCapturing: Bool { queue.sync { writer != nil } }

  // MARK: session lifecycle (shared by preview and capture)

  private func configureIfNeeded() throws {
    if configured { return }
    session.beginConfiguration()
    defer { session.commitConfiguration() }
    session.sessionPreset = .hd1280x720
    guard let cam = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .front) else {
      throw CaptureError.noCamera
    }
    let camInput = try AVCaptureDeviceInput(device: cam)
    guard session.canAddInput(camInput) else { throw CaptureError.cannotAddInput }
    session.addInput(camInput)

    output.videoSettings = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA]
    output.alwaysDiscardsLateVideoFrames = true
    output.setSampleBufferDelegate(self, queue: queue)
    guard session.canAddOutput(output) else { throw CaptureError.cannotAddOutput }
    session.addOutput(output)

    if let conn = output.connection(with: .video) {
      if #available(iOS 17.0, *) {
        if conn.isVideoRotationAngleSupported(90) { conn.videoRotationAngle = 90 }
      } else if conn.isVideoOrientationSupported {
        conn.videoOrientation = .portrait
      }
      if conn.isVideoMirroringSupported {
        conn.automaticallyAdjustsVideoMirroring = false
        conn.isVideoMirrored = true // selfie view, as people expect to see themselves
      }
    }
    configured = true
  }

  private func startSessionIfNeeded() throws {
    try configureIfNeeded()
    if !session.isRunning { queue.async { self.session.startRunning() } }
  }

  private func stopSessionIfIdle() {
    queue.async {
      if self.writer == nil && self.previewUsers == 0 && self.session.isRunning { self.session.stopRunning() }
    }
  }

  func previewAttached() {
    queue.sync { previewUsers += 1 }
    try? startSessionIfNeeded()
  }

  func previewDetached() {
    queue.sync { previewUsers = max(0, previewUsers - 1) }
    stopSessionIfIdle()
  }

  // MARK: recording

  func start(sessionId: String, interval: TimeInterval) throws {
    try queue.sync {
      if writer != nil { throw CaptureError.alreadyCapturing }
      let dir = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        .appendingPathComponent("rally-timelapses", isDirectory: true)
      try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
      let url = dir.appendingPathComponent("\(sessionId).mp4")
      try? FileManager.default.removeItem(at: url)

      let w = try AVAssetWriter(outputURL: url, fileType: .mp4)
      let settings: [String: Any] = [
        AVVideoCodecKey: AVVideoCodecType.h264,
        AVVideoWidthKey: Self.outWidth,
        AVVideoHeightKey: Self.outHeight,
        AVVideoScalingModeKey: AVVideoScalingModeResizeAspectFill, // centre crop 720x1280 -> 720x960
        AVVideoCompressionPropertiesKey: [
          AVVideoAverageBitRateKey: 1_000_000,
          AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel,
        ],
      ]
      let i = AVAssetWriterInput(mediaType: .video, outputSettings: settings)
      i.expectsMediaDataInRealTime = true
      let a = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: i, sourcePixelBufferAttributes: nil)
      guard w.canAdd(i) else { throw CaptureError.writer("cannot add input") }
      w.add(i)
      guard w.startWriting() else { throw CaptureError.writer(w.error?.localizedDescription ?? "startWriting") }
      w.startSession(atSourceTime: .zero)

      writer = w; input = i; adaptor = a; fileURL = url
      self.interval = max(1, interval)
      frames = 0; awayFrames = 0; lastKept = nil; backgroundedAt = nil
    }
    DispatchQueue.main.async { UIApplication.shared.isIdleTimerDisabled = true }
    try startSessionIfNeeded()
  }

  func stop() async throws -> [String: Any] {
    let (w, i, url, f, away): (AVAssetWriter?, AVAssetWriterInput?, URL?, Int64, Int64) = queue.sync {
      let r = (writer, input, fileURL, frames, awayFrames)
      writer = nil; input = nil; adaptor = nil; fileURL = nil
      return r
    }
    DispatchQueue.main.async { UIApplication.shared.isIdleTimerDisabled = false }
    stopSessionIfIdle()
    guard let w, let i, let url else { throw CaptureError.notCapturing }
    i.markAsFinished()
    if f == 0 {
      w.cancelWriting()
      throw CaptureError.writer("no frames were captured")
    }
    w.endSession(atSourceTime: CMTime(value: f, timescale: Self.fps))
    await w.finishWriting()
    if w.status != .completed { throw CaptureError.writer(w.error?.localizedDescription ?? "finishWriting") }
    return ["fileUri": url.absoluteString, "frames": f, "awayFrames": away]
  }

  // MARK: app lifecycle

  func handleBackground() {
    queue.async { if self.writer != nil { self.backgroundedAt = Date() } }
  }

  func handleForeground() {
    queue.async {
      guard self.writer != nil, let since = self.backgroundedAt else { return }
      self.backgroundedAt = nil
      // one grey frame for every interval missed while away
      let missed = Int(Date().timeIntervalSince(since) / self.interval)
      if missed > 0, let buf = self.awayBuffer {
        for _ in 0..<missed { if self.append(buf) { self.awayFrames += 1 } }
        self.lastKept = Date()
      }
    }
  }

  // MARK: frames

  func captureOutput(_ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer, from connection: AVCaptureConnection) {
    guard writer != nil, backgroundedAt == nil else { return }
    let now = Date()
    if let last = lastKept, now.timeIntervalSince(last) < interval { return }
    guard let px = CMSampleBufferGetImageBuffer(sampleBuffer) else { return }
    if append(px) { lastKept = now }
  }

  @discardableResult
  private func append(_ px: CVPixelBuffer) -> Bool {
    guard let input, let adaptor, input.isReadyForMoreMediaData else { return false }
    let ok = adaptor.append(px, withPresentationTime: CMTime(value: frames, timescale: Self.fps))
    if ok { frames += 1 }
    return ok
  }

  private static func solidBuffer(r: UInt8, g: UInt8, b: UInt8) -> CVPixelBuffer? {
    var buf: CVPixelBuffer?
    let attrs: [String: Any] = [kCVPixelBufferIOSurfacePropertiesKey as String: [:]]
    guard CVPixelBufferCreate(kCFAllocatorDefault, 720, 1280, kCVPixelFormatType_32BGRA, attrs as CFDictionary, &buf) == kCVReturnSuccess,
          let buf else { return nil }
    CVPixelBufferLockBaseAddress(buf, [])
    defer { CVPixelBufferUnlockBaseAddress(buf, []) }
    guard let base = CVPixelBufferGetBaseAddress(buf) else { return nil }
    let rowBytes = CVPixelBufferGetBytesPerRow(buf)
    for y in 0..<1280 {
      let row = base.advanced(by: y * rowBytes).assumingMemoryBound(to: UInt8.self)
      for x in 0..<720 {
        row[x * 4] = b; row[x * 4 + 1] = g; row[x * 4 + 2] = r; row[x * 4 + 3] = 255
      }
    }
    return buf
  }
}

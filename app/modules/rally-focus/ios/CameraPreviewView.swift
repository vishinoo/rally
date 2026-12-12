import AVFoundation
import ExpoModulesCore
import UIKit

/// Live front-camera preview sharing TimelapseRecorder's capture session, so what you
/// frame is exactly what gets recorded.
public final class CameraPreviewView: ExpoView {
  private let preview = AVCaptureVideoPreviewLayer()
  private var attached = false

  public required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    clipsToBounds = true
    backgroundColor = UIColor(red: 0x23 / 255, green: 0x24 / 255, blue: 0x21 / 255, alpha: 1)
    preview.videoGravity = .resizeAspectFill
    preview.session = TimelapseRecorder.shared.session
    layer.addSublayer(preview)
  }

  func setMirrored(_ mirrored: Bool) {
    guard let conn = preview.connection, conn.isVideoMirroringSupported else { return }
    conn.automaticallyAdjustsVideoMirroring = false
    conn.isVideoMirrored = mirrored
  }

  public override func layoutSubviews() {
    super.layoutSubviews()
    preview.frame = bounds
  }

  public override func didMoveToWindow() {
    super.didMoveToWindow()
    if window != nil, !attached {
      attached = true
      TimelapseRecorder.shared.previewAttached()
    } else if window == nil, attached {
      attached = false
      TimelapseRecorder.shared.previewDetached()
    }
  }
}

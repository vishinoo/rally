import AVFoundation
import ExpoModulesCore

public final class RallyFocusModule: Module {
  public func definition() -> ModuleDefinition {
    Name("RallyFocus")

    OnAppEntersForeground {
      LockController.shared.healIfExpired()
      TimelapseRecorder.shared.handleForeground()
    }

    OnAppEntersBackground {
      TimelapseRecorder.shared.handleBackground()
    }

    // MARK: lock

    Function("getAuthorizationStatus") { () -> String in
      LockController.shared.authorizationStatus()
    }

    AsyncFunction("requestAuthorization") { () async -> String in
      await LockController.shared.requestAuthorization()
    }

    AsyncFunction("pickAllowedApps") { () async throws -> [String: Int] in
      guard let vc = await MainActor.run(body: { self.appContext?.utilities?.currentViewController() }) else {
        throw LockError.noViewController
      }
      let r = await LockController.shared.pickAllowedApps(from: vc)
      return ["apps": r.apps, "categories": r.categories]
    }

    AsyncFunction("startLock") { (sessionId: String, endsAtIso: String, roomName: String?) throws in
      try LockController.shared.startLock(sessionId: sessionId, endsAtIso: endsAtIso, roomName: roomName)
    }

    AsyncFunction("stopLock") { (reason: String) in
      LockController.shared.stopLock()
    }

    Function("getLockState") { () -> [String: Any] in
      LockController.shared.lockState()
    }

    // MARK: camera + capture

    AsyncFunction("getCameraPermission") { () -> String in
      Self.cameraStatus()
    }

    AsyncFunction("requestCameraPermission") { () async -> String in
      _ = await AVCaptureDevice.requestAccess(for: .video)
      return Self.cameraStatus()
    }

    AsyncFunction("startCapture") { (sessionId: String, intervalSeconds: Double) throws in
      try TimelapseRecorder.shared.start(sessionId: sessionId, interval: intervalSeconds)
    }

    AsyncFunction("stopCapture") { () async throws -> [String: Any] in
      try await TimelapseRecorder.shared.stop()
    }

    Function("isCapturing") { () -> Bool in
      TimelapseRecorder.shared.isCapturing
    }

    // MARK: recap

    AsyncFunction("composeRecap") { (input: RecapInputRecord, plan: RecapPlanRecord) async throws -> [String: Any] in
      try await RecapComposer.compose(input, plan)
    }

    // MARK: view

    View(CameraPreviewView.self) {
      Prop("mirrored") { (view: CameraPreviewView, mirrored: Bool?) in
        view.setMirrored(mirrored ?? true)
      }
    }
  }

  private static func cameraStatus() -> String {
    switch AVCaptureDevice.authorizationStatus(for: .video) {
    case .authorized: return "granted"
    case .denied, .restricted: return "denied"
    case .notDetermined: return "undetermined"
    @unknown default: return "undetermined"
    }
  }
}

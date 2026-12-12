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

    Function("isLockSupported") { () -> Bool in
      LockController.isSupported
    }

    Function("getAuthorizationStatus") { () -> String in
      LockController.shared.authorizationStatus()
    }

    AsyncFunction("requestAuthorization") { () async -> String in
      await LockController.shared.requestAuthorization()
    }

    AsyncFunction("pickApps") { (mode: String) async throws -> [String: Int] in
      guard let vc = await MainActor.run(body: { self.appContext?.utilities?.currentViewController() }) else {
        throw LockError.noViewController
      }
      return await LockController.shared.pickApps(LockMode(rawValue: mode) ?? .block, from: vc)
    }

    Function("getSelectionCounts") { (mode: String) -> [String: Int] in
      RallyShared.counts(LockMode(rawValue: mode) ?? .block)
    }

    Function("getPreferredMode") { () -> String in
      RallyShared.preferredMode.rawValue
    }

    Function("setPreferredMode") { (mode: String) in
      if let m = LockMode(rawValue: mode) { RallyShared.preferredMode = m }
    }

    AsyncFunction("startLock") { (sessionId: String, endsAtIso: String, roomName: String?, mode: String) throws -> Int in
      try LockController.shared.startLock(
        sessionId: sessionId, endsAtIso: endsAtIso, roomName: roomName, mode: LockMode(rawValue: mode) ?? .block)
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

    // First view is the module's default (CameraPreview); others are looked up by name.
    View(CameraPreviewView.self) {
      Prop("mirrored") { (view: CameraPreviewView, mirrored: Bool?) in
        view.setMirrored(mirrored ?? true)
      }
    }

    View(SelectedAppsView.self) {
      Prop("mode") { (view: SelectedAppsView, mode: String?) in
        view.setMode(mode ?? "block")
      }
      Prop("version") { (view: SelectedAppsView, version: Int?) in
        view.setVersion(version ?? 0)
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

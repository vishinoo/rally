import Foundation
import SwiftUI
import UIKit
import FamilyControls
import ManagedSettings
import DeviceActivity

enum LockError: Error, CustomStringConvertible {
  case notAuthorized
  case badDate(String)
  case alreadyEnded
  case noViewController

  var description: String {
    switch self {
    case .notAuthorized: return "Screen Time access has not been granted to Rally"
    case .badDate(let s): return "endsAtIso is not a valid ISO 8601 date: \(s)"
    case .alreadyEnded: return "endsAt is in the past"
    case .noViewController: return "No view controller to present the app picker from"
    }
  }
}

final class LockController {
  static let shared = LockController()
  private let center = DeviceActivityCenter()

  // MARK: authorization

  func authorizationStatus() -> String {
    switch AuthorizationCenter.shared.authorizationStatus {
    case .approved: return "approved"
    case .denied: return "denied"
    case .notDetermined: return "notDetermined"
    @unknown default: return "notDetermined"
    }
  }

  @MainActor
  func requestAuthorization() async -> String {
    do {
      try await AuthorizationCenter.shared.requestAuthorization(for: .individual)
    } catch {
      // The user declined, or the device doesn't allow it (e.g. a child account without parent
      // approval). Status reflects that.
    }
    return authorizationStatus()
  }

  // MARK: lock

  func startLock(sessionId: String, endsAtIso: String, roomName: String?) throws {
    guard AuthorizationCenter.shared.authorizationStatus == .approved else { throw LockError.notAuthorized }
    guard let endsAt = Self.parseISO(endsAtIso) else { throw LockError.badDate(endsAtIso) }
    guard endsAt > Date() else { throw LockError.alreadyEnded }

    let d = RallyShared.defaults
    d.set(sessionId, forKey: RallyShared.lockSessionKey)
    d.set(endsAt.timeIntervalSince1970, forKey: RallyShared.lockEndsAtKey)
    d.set(roomName, forKey: RallyShared.lockRoomKey)
    RallyShared.applyShield()

    // The monitor extension clears the shield at intervalDidEnd, even if Rally isn't running.
    // Schedules shorter than 15 minutes are rejected by iOS; then only the app (healIfExpired)
    // can unlock on time.
    center.stopMonitoring()
    let cal = Calendar.current
    let parts: Set<Calendar.Component> = [.year, .month, .day, .hour, .minute, .second]
    let schedule = DeviceActivitySchedule(
      intervalStart: cal.dateComponents(parts, from: Date()),
      intervalEnd: cal.dateComponents(parts, from: endsAt),
      repeats: false
    )
    do {
      try center.startMonitoring(DeviceActivityName(RallyShared.activityPrefix + sessionId), during: schedule)
    } catch {
      NSLog("[RallyFocus] DeviceActivity monitoring not started (\(error)); relying on in-app unlock")
    }
  }

  func stopLock() {
    center.stopMonitoring()
    RallyShared.clearShield()
  }

  /// Keys are omitted (not null) when unlocked; the JS wrapper fills in nulls.
  func lockState() -> [String: Any] {
    let d = RallyShared.defaults
    guard let id = d.string(forKey: RallyShared.lockSessionKey) else { return ["locked": false] }
    let endsAt = Date(timeIntervalSince1970: d.double(forKey: RallyShared.lockEndsAtKey))
    return ["locked": true, "sessionId": id, "endsAtIso": ISO8601DateFormatter().string(from: endsAt)]
  }

  /// Called when Rally comes to the foreground: unlocks if the end time has passed
  /// (covers short sessions and any missed extension callback).
  func healIfExpired() {
    let d = RallyShared.defaults
    guard d.string(forKey: RallyShared.lockSessionKey) != nil else { return }
    let endsAt = d.double(forKey: RallyShared.lockEndsAtKey)
    if endsAt > 0 && Date().timeIntervalSince1970 >= endsAt { stopLock() }
  }

  // MARK: allowed-apps picker

  @MainActor
  func pickAllowedApps(from presenter: UIViewController) async -> (apps: Int, categories: Int) {
    await withCheckedContinuation { (cont: CheckedContinuation<(apps: Int, categories: Int), Never>) in
      let model = PickerModel(selection: RallyShared.loadSelection())
      var host: UIHostingController<AllowedAppsPicker>!
      let picker = AllowedAppsPicker(model: model) {
        RallyShared.saveSelection(model.selection)
        // Re-apply if a lock is running so the new allowed list takes effect immediately.
        if RallyShared.defaults.string(forKey: RallyShared.lockSessionKey) != nil { RallyShared.applyShield() }
        host.dismiss(animated: true)
        cont.resume(returning: (apps: model.selection.applicationTokens.count, categories: model.selection.categoryTokens.count))
      }
      host = UIHostingController(rootView: picker)
      host.isModalInPresentation = true
      presenter.present(host, animated: true)
    }
  }

  static func parseISO(_ s: String) -> Date? {
    let f = ISO8601DateFormatter()
    f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    if let d = f.date(from: s) { return d }
    f.formatOptions = [.withInternetDateTime]
    return f.date(from: s)
  }
}

final class PickerModel: ObservableObject {
  @Published var selection: FamilyActivitySelection
  init(selection: FamilyActivitySelection) { self.selection = selection }
}

struct AllowedAppsPicker: View {
  @ObservedObject var model: PickerModel
  let onDone: () -> Void

  var body: some View {
    NavigationStack {
      FamilyActivityPicker(selection: $model.selection)
        .navigationTitle("Allowed while locked")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
          ToolbarItem(placement: .confirmationAction) { Button("Done", action: onDone) }
        }
    }
  }
}

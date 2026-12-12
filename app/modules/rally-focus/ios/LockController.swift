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
  case emptyBlockList

  var description: String {
    switch self {
    case .notAuthorized: return "Screen Time access has not been granted to Rally"
    case .badDate(let s): return "endsAtIso is not a valid ISO 8601 date: \(s)"
    case .alreadyEnded: return "endsAt is in the past"
    case .noViewController: return "No view controller to present the app picker from"
    case .emptyBlockList: return "Pick at least one app to block"
    }
  }
}

final class LockController {
  static let shared = LockController()
  private let center = DeviceActivityCenter()

  // MARK: authorization

  /// False in builds made without the Family Controls entitlement (RALLY_SCREEN_TIME=off sets
  /// RallyScreenTimeEnabled = NO in Info.plist). Then no lock can ever be approved.
  static var isSupported: Bool {
    (Bundle.main.object(forInfoDictionaryKey: "RallyScreenTimeEnabled") as? Bool) ?? true
  }

  func authorizationStatus() -> String {
    guard Self.isSupported else { return "unavailable" }
    switch AuthorizationCenter.shared.authorizationStatus {
    case .approved: return "approved"
    case .denied: return "denied"
    case .notDetermined: return "notDetermined"
    @unknown default: return "notDetermined"
    }
  }

  @MainActor
  func requestAuthorization() async -> String {
    guard Self.isSupported else { return "unavailable" }
    do {
      try await AuthorizationCenter.shared.requestAuthorization(for: .individual)
    } catch {
      // The user declined, or the device doesn't allow it (e.g. a child account without parent
      // approval). Status reflects that.
    }
    return authorizationStatus()
  }

  // MARK: lock

  /// Returns the number of things blocked (block mode) or 0 (allow mode).
  @discardableResult
  func startLock(sessionId: String, endsAtIso: String, roomName: String?, mode: LockMode) throws -> Int {
    guard Self.isSupported, AuthorizationCenter.shared.authorizationStatus == .approved else { throw LockError.notAuthorized }
    guard let endsAt = Self.parseISO(endsAtIso) else { throw LockError.badDate(endsAtIso) }
    guard endsAt > Date() else { throw LockError.alreadyEnded }
    let blocked = mode == .block ? RallyShared.blockedCount() : 0
    if mode == .block && blocked == 0 { throw LockError.emptyBlockList }

    let d = RallyShared.defaults
    d.set(sessionId, forKey: RallyShared.lockSessionKey)
    d.set(endsAt.timeIntervalSince1970, forKey: RallyShared.lockEndsAtKey)
    d.set(roomName, forKey: RallyShared.lockRoomKey)
    d.set(mode.rawValue, forKey: RallyShared.lockModeKey)
    RallyShared.applyShield(mode)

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
    return blocked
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
    return [
      "locked": true, "sessionId": id, "endsAtIso": ISO8601DateFormatter().string(from: endsAt),
      "mode": d.string(forKey: RallyShared.lockModeKey) ?? LockMode.allow.rawValue,
    ]
  }

  /// Called when Rally comes to the foreground: unlocks if the end time has passed
  /// (covers short sessions and any missed extension callback).
  func healIfExpired() {
    let d = RallyShared.defaults
    guard d.string(forKey: RallyShared.lockSessionKey) != nil else { return }
    let endsAt = d.double(forKey: RallyShared.lockEndsAtKey)
    if endsAt > 0 && Date().timeIntervalSince1970 >= endsAt { stopLock() }
  }

  // MARK: app pickers

  /// Apple's picker for the block list or the allowed list. Returns counts for that list.
  /// While a lock is running, editing can only make it stricter: a block list can grow but
  /// not shrink, and the allowed list can't change (otherwise the picker is a way out).
  @MainActor
  func pickApps(_ mode: LockMode, from presenter: UIViewController) async -> [String: Int] {
    await withCheckedContinuation { (cont: CheckedContinuation<[String: Int], Never>) in
      let before = RallyShared.loadSelection(mode)
      let model = PickerModel(selection: before)
      var host: UIHostingController<AppsPicker>!
      let picker = AppsPicker(model: model, mode: mode) {
        let running = RallyShared.defaults.string(forKey: RallyShared.lockSessionKey) != nil
        let runningMode = LockMode(rawValue: RallyShared.defaults.string(forKey: RallyShared.lockModeKey) ?? "")
        if running && runningMode == mode {
          if mode == .block {
            var merged = model.selection
            merged.applicationTokens.formUnion(before.applicationTokens)
            merged.categoryTokens.formUnion(before.categoryTokens)
            merged.webDomainTokens.formUnion(before.webDomainTokens)
            RallyShared.saveSelection(merged, mode)
            RallyShared.applyShield(mode)
          }
          // allow mode during a lock: keep the old list
        } else {
          RallyShared.saveSelection(model.selection, mode)
        }
        host.dismiss(animated: true)
        cont.resume(returning: RallyShared.counts(mode))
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

struct AppsPicker: View {
  @ObservedObject var model: PickerModel
  let mode: LockMode
  let onDone: () -> Void

  var body: some View {
    NavigationStack {
      FamilyActivityPicker(
        headerText: mode == .block
          ? "Pick what distracts you: Instagram, TikTok, YouTube, games. They're blocked while you study."
          : "Everything else is blocked while you study. Pick apps you need, like Notes or a calculator.",
        selection: $model.selection
      )
        .navigationTitle(mode == .block ? "Block while studying" : "Allowed while locked")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
          ToolbarItem(placement: .confirmationAction) { Button("Done", action: onDone) }
        }
    }
  }
}

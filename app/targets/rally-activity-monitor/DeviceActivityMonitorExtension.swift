import DeviceActivity
import Foundation
import ManagedSettings

/// iOS calls this at the session's end time (DeviceActivitySchedule.intervalEnd), even when
/// Rally is not running, so the lock can never outlive the session.
/// Keep these names in sync with app/modules/rally-focus/ios/RallyShared.swift.
class DeviceActivityMonitorExtension: DeviceActivityMonitor {
  private let appGroup = "group.app.rally.ios"
  private let storeName = ManagedSettingsStore.Name("rally.session")
  private let prefix = "rally.session."

  override func intervalDidEnd(for activity: DeviceActivityName) {
    super.intervalDidEnd(for: activity)
    guard activity.rawValue.hasPrefix(prefix) else { return }
    let sessionId = String(activity.rawValue.dropFirst(prefix.count))
    let defaults = UserDefaults(suiteName: appGroup)

    // Only clear if this is still the active lock (a newer session may have started).
    if let current = defaults?.string(forKey: "rally.lock.sessionId"), current != sessionId { return }

    ManagedSettingsStore(named: storeName).clearAllSettings()
    defaults?.removeObject(forKey: "rally.lock.sessionId")
    defaults?.removeObject(forKey: "rally.lock.endsAt")
    defaults?.removeObject(forKey: "rally.lock.roomName")
  }
}

import Foundation
import FamilyControls
import ManagedSettings
import DeviceActivity

/// State shared between the app and its two extensions through the App Group.
/// The same constants are copied into app/targets/*/RallyShared.swift (extensions can't link this pod).
enum RallyShared {
  static let appGroup = "group.app.rally.ios"
  static let storeName = ManagedSettingsStore.Name("rally.session")
  static let activityPrefix = "rally.session."

  static let selectionKey = "rally.allowedSelection"
  static let lockSessionKey = "rally.lock.sessionId"
  static let lockEndsAtKey = "rally.lock.endsAt"
  static let lockRoomKey = "rally.lock.roomName"

  static var defaults: UserDefaults { UserDefaults(suiteName: appGroup) ?? .standard }

  static func loadSelection() -> FamilyActivitySelection {
    guard let data = defaults.data(forKey: selectionKey),
          let sel = try? JSONDecoder().decode(FamilyActivitySelection.self, from: data) else {
      return FamilyActivitySelection()
    }
    return sel
  }

  static func saveSelection(_ sel: FamilyActivitySelection) {
    if let data = try? JSONEncoder().encode(sel) { defaults.set(data, forKey: selectionKey) }
  }

  /// Blocks every app and website except the user's allowed ones. Phone and Emergency SOS
  /// are never blockable by iOS.
  static func applyShield() {
    let sel = loadSelection()
    let store = ManagedSettingsStore(named: storeName)
    store.shield.applicationCategories = .all(except: sel.applicationTokens)
    store.shield.webDomainCategories = .all(except: sel.webDomainTokens)
  }

  static func clearShield() {
    ManagedSettingsStore(named: storeName).clearAllSettings()
    defaults.removeObject(forKey: lockSessionKey)
    defaults.removeObject(forKey: lockEndsAtKey)
    defaults.removeObject(forKey: lockRoomKey)
  }
}

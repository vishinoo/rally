import Foundation
import FamilyControls
import ManagedSettings
import DeviceActivity

/// How a lock shields apps.
///  - block: only the apps, categories and sites the user picked (e.g. Instagram, YouTube).
///  - allow: everything except the apps the user allows ("strict").
enum LockMode: String {
  case block
  case allow
}

/// State shared between the app and its two extensions through the App Group.
/// The extensions only clear the shield and read the lock keys below.
enum RallyShared {
  static let appGroup = "group.app.rally.ios"
  static let storeName = ManagedSettingsStore.Name("rally.session")
  static let activityPrefix = "rally.session."

  static let allowSelectionKey = "rally.allowedSelection"
  static let blockSelectionKey = "rally.blockSelection"
  static let preferredModeKey = "rally.lock.preferredMode"
  static let lockSessionKey = "rally.lock.sessionId"
  static let lockEndsAtKey = "rally.lock.endsAt"
  static let lockRoomKey = "rally.lock.roomName"
  static let lockModeKey = "rally.lock.mode"

  /// ManagedSettings shields at most 50 individual apps; past that, pick categories.
  static let maxShieldedApps = 50

  static var defaults: UserDefaults { UserDefaults(suiteName: appGroup) ?? .standard }

  static func key(for mode: LockMode) -> String { mode == .block ? blockSelectionKey : allowSelectionKey }

  static func loadSelection(_ mode: LockMode) -> FamilyActivitySelection {
    guard let data = defaults.data(forKey: key(for: mode)),
          let sel = try? JSONDecoder().decode(FamilyActivitySelection.self, from: data) else {
      return FamilyActivitySelection()
    }
    return sel
  }

  static func saveSelection(_ sel: FamilyActivitySelection, _ mode: LockMode) {
    if let data = try? JSONEncoder().encode(sel) { defaults.set(data, forKey: key(for: mode)) }
  }

  static var preferredMode: LockMode {
    get { LockMode(rawValue: defaults.string(forKey: preferredModeKey) ?? "") ?? .block }
    set { defaults.set(newValue.rawValue, forKey: preferredModeKey) }
  }

  static func counts(_ mode: LockMode) -> [String: Int] {
    let sel = loadSelection(mode)
    return [
      "apps": sel.applicationTokens.count,
      "categories": sel.categoryTokens.count,
      "webDomains": sel.webDomainTokens.count,
    ]
  }

  /// Number of things a block list shields (apps + categories + sites).
  static func blockedCount() -> Int {
    let c = counts(.block)
    return (c["apps"] ?? 0) + (c["categories"] ?? 0) + (c["webDomains"] ?? 0)
  }

  /// Applies the shield for `mode`. Phone and Emergency SOS are never blockable by iOS,
  /// and an app is never shielded by its own ManagedSettings store, so Rally stays usable.
  static func applyShield(_ mode: LockMode) {
    let store = ManagedSettingsStore(named: storeName)
    store.clearAllSettings()
    switch mode {
    case .allow:
      let sel = loadSelection(.allow)
      store.shield.applicationCategories = .all(except: sel.applicationTokens)
      store.shield.webDomainCategories = .all(except: sel.webDomainTokens)
    case .block:
      let sel = loadSelection(.block)
      let apps = Set(sel.applicationTokens.prefix(maxShieldedApps))
      store.shield.applications = apps.isEmpty ? nil : apps
      store.shield.applicationCategories = sel.categoryTokens.isEmpty ? nil : .specific(sel.categoryTokens)
      store.shield.webDomains = sel.webDomainTokens.isEmpty ? nil : sel.webDomainTokens
      store.shield.webDomainCategories = sel.categoryTokens.isEmpty ? nil : .specific(sel.categoryTokens)
    }
  }

  static func clearShield() {
    ManagedSettingsStore(named: storeName).clearAllSettings()
    defaults.removeObject(forKey: lockSessionKey)
    defaults.removeObject(forKey: lockEndsAtKey)
    defaults.removeObject(forKey: lockRoomKey)
    defaults.removeObject(forKey: lockModeKey)
  }
}

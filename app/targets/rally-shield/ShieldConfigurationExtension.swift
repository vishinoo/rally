import Foundation
import ManagedSettings
import ManagedSettingsUI
import UIKit

/// The screen shown over a blocked app during a Rally session.
/// Reads the room name and end time the app saved in the App Group.
class ShieldConfigurationExtension: ShieldConfigurationDataSource {
  private let defaults = UserDefaults(suiteName: "group.app.rally.ios")

  private let charcoal = UIColor(red: 0x1C / 255, green: 0x1D / 255, blue: 0x1B / 255, alpha: 1)
  private let paper = UIColor(red: 0xF4 / 255, green: 0xF1 / 255, blue: 0xEA / 255, alpha: 1)
  private let muted = UIColor(red: 0x9A / 255, green: 0x98 / 255, blue: 0x8F / 255, alpha: 1)
  private let forest = UIColor(red: 0x3F / 255, green: 0x5A / 255, blue: 0x47 / 255, alpha: 1)

  override func configuration(shielding application: Application) -> ShieldConfiguration { make() }
  override func configuration(shielding application: Application, in category: ActivityCategory) -> ShieldConfiguration { make() }
  override func configuration(shielding webDomain: WebDomain) -> ShieldConfiguration { make() }
  override func configuration(shielding webDomain: WebDomain, in category: ActivityCategory) -> ShieldConfiguration { make() }

  private func make() -> ShieldConfiguration {
    let room = defaults?.string(forKey: "rally.lock.roomName")
    let title = room.map { "Locked in with \($0)" } ?? "You're locked in"

    var subtitle = "Your room is still focusing."
    let endsAt = defaults?.double(forKey: "rally.lock.endsAt") ?? 0
    if endsAt > 0 {
      let f = DateFormatter()
      f.timeStyle = .short
      f.dateStyle = .none
      subtitle = "Unlocks at \(f.string(from: Date(timeIntervalSince1970: endsAt))). Your friends can see if you leave."
    }

    return ShieldConfiguration(
      backgroundBlurStyle: .systemUltraThinMaterialDark,
      backgroundColor: charcoal,
      icon: nil,
      title: ShieldConfiguration.Label(text: title, color: paper),
      subtitle: ShieldConfiguration.Label(text: subtitle, color: muted),
      primaryButtonLabel: ShieldConfiguration.Label(text: "Back to studying", color: paper),
      primaryButtonBackgroundColor: forest,
      secondaryButtonLabel: nil
    )
  }
}

import ExpoModulesCore
import FamilyControls
import ManagedSettings
import SwiftUI
import UIKit

/// Shows the icons of the apps, categories and sites in the block or allowed list.
/// Apple renders them from opaque tokens (Label(token)); Rally never learns the names.
/// `version` is bumped by JS after the picker closes, to re-read the saved list.
final class SelectedAppsView: ExpoView {
  private var host: UIHostingController<SelectedAppsList>?
  private var mode: LockMode = .block
  private var version = 0

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    clipsToBounds = true
    render()
  }

  func setMode(_ raw: String) {
    mode = LockMode(rawValue: raw) ?? .block
    render()
  }

  func setVersion(_ v: Int) {
    version = v
    render()
  }

  private func render() {
    let view = SelectedAppsList(selection: RallyShared.loadSelection(mode))
    if let host {
      host.rootView = view
    } else {
      let h = UIHostingController(rootView: view)
      h.view.backgroundColor = .clear
      h.view.frame = bounds
      h.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
      addSubview(h.view)
      host = h
    }
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    host?.view.frame = bounds
  }
}

struct SelectedAppsList: View {
  let selection: FamilyActivitySelection

  var body: some View {
    ScrollView(.horizontal, showsIndicators: false) {
      HStack(spacing: 10) {
        ForEach(Array(selection.applicationTokens), id: \.self) { token in
          Label(token).labelStyle(.iconOnly).scaleEffect(1.4).frame(width: 40, height: 40)
        }
        ForEach(Array(selection.categoryTokens), id: \.self) { token in
          Label(token).labelStyle(.iconOnly).scaleEffect(1.4).frame(width: 40, height: 40)
        }
        ForEach(Array(selection.webDomainTokens), id: \.self) { token in
          Label(token).labelStyle(.iconOnly).scaleEffect(1.4).frame(width: 40, height: 40)
        }
      }
      .padding(.horizontal, 2)
    }
  }
}

Pod::Spec.new do |s|
  s.name           = 'RallyFocus'
  s.version        = '1.0.0'
  s.summary        = 'Rally: Screen Time lock, timelapse capture and group recap composition'
  s.description    = s.summary
  s.license        = 'MIT'
  s.author         = 'Rally'
  s.homepage       = 'https://github.com/vishinoo/rally'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'FamilyControls', 'ManagedSettings', 'DeviceActivity', 'AVFoundation', 'CoreImage', 'QuartzCore', 'SwiftUI'

  s.source_files = '**/*.{h,m,swift}'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end

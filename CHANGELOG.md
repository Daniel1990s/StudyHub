# StudyHub Changelog

All notable updates and upgrades are separated by version.

## v1.1.0 (Android Mobile Upgrade)
- Fixed post and comment reactions via atomic `/api/reactions` transactions and offline queue support.
- Added 4-tab mobile bottom navigation (`Chats`, `Community`, `Meetings`, `Profile`) and `CommunityHubPage`.
- Added 3 customizable Home Screen Layouts (`Chats First`, `Dashboard First`, `Hybrid Home`) in Settings.
- Upgraded messaging with voice recording/playback, typing indicators, pin/forward messages, disappearing messages, and read receipt controls.
- Added Firebase Auth + Firestore offline persistence, `@capacitor/preferences`, per-account offline sync queue, native push notifications, and StudyHub Android/iOS app icons & splash screens.
- Configured versioned Android Debug APK and signed Release APK/AAB CI builds.

## v1.0.0 (Initial Platform Release)
- Core StudyHub web platform with University/Department/SuperAdmin dashboards, Explore, Projects, Resources, Study Groups, Calendar, LiveKit Meetings, and Messaging.

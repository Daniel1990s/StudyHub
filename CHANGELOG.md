# StudyHub Changelog

All notable updates and upgrades are separated by version.

## v1.4.0 (Android Chat Switching, Attachment Popup & Fast Voice/Video Meetings)
- Fixed Android chat switching (`MessagesPage.tsx` & `App.tsx`) with full-screen contact list vs conversation thread toggle, `?chat=` URL sync, and Android back button / header back arrow support.
- Fixed starting new direct chats from People and search results via `handleStartDirectChat` and `?with=` cleanup so new conversations open immediately.
- Moved attached file previews out of the message input box into a dedicated floating attachment preview card above the composer with image thumbnail, file size, and remove button.
- Optimized `MeetingsPage.tsx` for fast WhatsApp/Telegram-style calls with a 3.5-second token/LiveKit fallback timeout, one-tap `Voice` (audio-only) and `Video` join buttons, and live Audio-Only / Video switching.

## v1.3.0 (Android 5-Tab Navigation, Quick Access Sheet & Spacious Density)
- Completely removed sidebar and hamburger menu on native Android (`AppLayout.tsx`) while keeping the web sidebar and web mobile drawer unchanged.
- Implemented the 5-tab Android bottom navigation (`Home`, `Chats`, `Community`, `Meetings`, `Profile`) via `ANDROID_BOTTOM_NAV`.
- Added the `QuickAccessSheet` bottom sheet in the header (`Calendar`, `Notifications`, `Quick Search`, `Announcements`) with swipe-down, tap-outside, and Android back-button dismissal.
- Added `Account & Settings` quick navigation links and `Sign Out` to `ProfilePage.tsx`.
- Added `Spacious` layout density (`data-density="spacious"`) alongside `Compact` and `Comfortable`.
- Fixed dark-mode `Choose File` button visibility on resource uploads (`ResourcesPage.tsx` and `globals.css`).

## v1.2.0 (Session Restoration, Privacy/Notifications Fix & Android Drawer)
- Fixed Android session restoration at `/` via `RootEntry` (`src/app/App.tsx`) and `studyhub_last_route` persistence so reopening StudyHub restores the authenticated session instead of showing the public welcome page.
- Fixed privacy and notification settings `"You do not have permission to perform this action."` error via authenticated `/api/user-preferences` endpoint (`api/user-preferences.ts`) and `updateMyPreferences()` with offline queueing.
- Added per-category notification toggles (`messageNotifications`, `meetingNotifications`, `communityNotifications`) and Active Sessions card in `SettingsPage.tsx`, and fixed Unblock to use `unblockUser()`.
- Redesigned the Android mobile drawer (`AppLayout.tsx`) with collapsible `MAIN`, `ACADEMIC`, `PERSONAL`, `ADMINISTRATION`, and `ACCOUNT` sections and back-button dismissal while leaving the web sidebar unchanged.
- Applied Layout Density (`data-density="compact"`) across `themeStore.ts` and `globals.css`, and scoped Reset to Default to appearance preferences.

## v1.1.0 (Android Mobile Upgrade)
- Fixed post and comment reactions via atomic `/api/reactions` transactions and offline queue support.
- Added 4-tab mobile bottom navigation (`Chats`, `Community`, `Meetings`, `Profile`) and `CommunityHubPage`.
- Added 3 customizable Home Screen Layouts (`Chats First`, `Dashboard First`, `Hybrid Home`) in Settings.
- Upgraded messaging with voice recording/playback, typing indicators, pin/forward messages, disappearing messages, and read receipt controls.
- Added Firebase Auth + Firestore offline persistence, `@capacitor/preferences`, per-account offline sync queue, native push notifications, and StudyHub Android/iOS app icons & splash screens.
- Configured versioned Android Debug APK and signed Release APK/AAB CI builds.

## v1.0.0 (Initial Platform Release)
- Core StudyHub web platform with University/Department/SuperAdmin dashboards, Explore, Projects, Resources, Study Groups, Calendar, LiveKit Meetings, and Messaging.

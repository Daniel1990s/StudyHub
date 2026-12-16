import {
  Bell,
  BookOpen,
  Building2,
  Calendar,
  Compass,
  FolderKanban,
  Globe2,
  GraduationCap,
  Home,
  Megaphone,
  MessageSquare,
  Settings,
  ShieldCheck,
  User,
  Users,
  Video,
  type LucideIcon,
} from 'lucide-react';
import type { UserRole } from '@/types';

export type NavBadgeKey =
  | 'notifications'
  | 'messages'
  | 'announcements'
  | 'meetings'
  | 'resources'
  | 'calendar'
  | 'projects'
  | 'groups';

export interface NavItem {
  label: string;
  to: string;
  icon: LucideIcon;
  roles?: UserRole[];
  badgeKey?: NavBadgeKey;
}

export const MAIN_NAV_ITEMS: NavItem[] = [
  { label: 'Home', to: '/app', icon: Home },
  { label: 'Explore', to: '/app/explore', icon: Compass },
  { label: 'Global Community', to: '/app/global', icon: Globe2 },
  { label: 'My University', to: '/app/school', icon: Building2 },
  { label: 'Study Groups', to: '/app/groups', icon: Users, badgeKey: 'groups' },
  { label: 'Projects', to: '/app/projects', icon: FolderKanban, badgeKey: 'projects' },
  { label: 'Resources', to: '/app/resources', icon: BookOpen, badgeKey: 'resources' },
  { label: 'Messages', to: '/app/messages', icon: MessageSquare, badgeKey: 'messages' },
  { label: 'Meetings', to: '/app/meetings', icon: Video, badgeKey: 'meetings' },
  { label: 'Calendar', to: '/app/calendar', icon: Calendar, badgeKey: 'calendar' },
  { label: 'Notifications', to: '/app/notifications', icon: Bell, badgeKey: 'notifications' },
  { label: 'Announcements', to: '/app/announcements', icon: Megaphone, badgeKey: 'announcements' },
  { label: 'Profile', to: '/app/profile', icon: User },
  { label: 'Settings', to: '/app/settings', icon: Settings },
];

export const ADMIN_NAV_ITEMS: NavItem[] = [
  {
    label: 'Super Admin',
    to: '/app/admin/super',
    icon: ShieldCheck,
    roles: ['super_admin'],
  },
  {
    label: 'University Admin',
    to: '/app/admin/school',
    icon: Building2,
    roles: ['school_admin', 'super_admin'],
  },
  {
    label: 'Department Admin',
    to: '/app/admin/department',
    icon: GraduationCap,
    roles: ['department_admin'],
  },
];

export const MOBILE_BOTTOM_NAV: NavItem[] = [
  { label: 'Chats', to: '/app/messages', icon: MessageSquare, badgeKey: 'messages' },
  { label: 'Community', to: '/app/community', icon: Globe2 },
  { label: 'Meetings', to: '/app/meetings', icon: Video, badgeKey: 'meetings' },
  { label: 'Profile', to: '/app/profile', icon: User },
];

export const ANDROID_BOTTOM_NAV: NavItem[] = [
  { label: 'Home', to: '/app', icon: Home },
  { label: 'Chats', to: '/app/messages', icon: MessageSquare, badgeKey: 'messages' },
  { label: 'Community', to: '/app/community', icon: Globe2 },
  { label: 'Meetings', to: '/app/meetings', icon: Video, badgeKey: 'meetings' },
  { label: 'Profile', to: '/app/profile', icon: User },
];

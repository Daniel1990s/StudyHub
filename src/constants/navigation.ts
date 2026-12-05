import {
  Bell,
  BookOpen,
  Building2,
  Calendar,
  Compass,
  FolderKanban,
  Globe2,
  Home,
  Megaphone,
  MessageSquare,
  Search,
  Settings,
  ShieldCheck,
  User,
  Users,
  Video,
  type LucideIcon,
} from 'lucide-react';
import type { UserRole } from '@/types';

export interface NavItem {
  label: string;
  to: string;
  icon: LucideIcon;
  roles?: UserRole[];
  badgeKey?: 'notifications' | 'messages';
}

export const MAIN_NAV_ITEMS: NavItem[] = [
  { label: 'Home', to: '/app', icon: Home },
  { label: 'Explore', to: '/app/explore', icon: Compass },
  { label: 'Global Community', to: '/app/global', icon: Globe2 },
  { label: 'My University', to: '/app/school', icon: Building2 },
  { label: 'Study Groups', to: '/app/groups', icon: Users },
  { label: 'Projects', to: '/app/projects', icon: FolderKanban },
  { label: 'Resources', to: '/app/resources', icon: BookOpen },
  { label: 'Messages', to: '/app/messages', icon: MessageSquare, badgeKey: 'messages' },
  { label: 'Meetings', to: '/app/meetings', icon: Video },
  { label: 'Calendar', to: '/app/calendar', icon: Calendar },
  { label: 'Notifications', to: '/app/notifications', icon: Bell, badgeKey: 'notifications' },
  { label: 'Announcements', to: '/app/announcements', icon: Megaphone },
  { label: 'Search', to: '/app/search', icon: Search },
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
];

export const MOBILE_BOTTOM_NAV: NavItem[] = [
  { label: 'Home', to: '/app', icon: Home },
  { label: 'Community', to: '/app/global', icon: Globe2 },
  { label: 'Projects', to: '/app/projects', icon: FolderKanban },
  { label: 'Messages', to: '/app/messages', icon: MessageSquare, badgeKey: 'messages' },
  { label: 'Calendar', to: '/app/calendar', icon: Calendar },
];

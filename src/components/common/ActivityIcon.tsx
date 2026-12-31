import React from 'react';
import {
  BarChart3,
  Bell,
  Calendar,
  Camera,
  Code2,
  ExternalLink,
  FileText,
  Globe,
  HelpCircle,
  Info,
  MapPin,
  MessageSquare,
  Shield,
  ShoppingBag,
  Tag,
  Ticket
} from 'lucide-react';
import { runtime } from '../../lib/runtime';
import type { ActivityType } from '../../types/activity';

export interface ActivityIconProps {
  type?: ActivityType | string;
  icon?: string;
  size?: number;
  className?: string;
}

export const ActivityIcon: React.FC<ActivityIconProps> = ({
  type,
  icon,
  size = 18,
  className = ''
}) => {
  const cleanIcon = runtime.stripEmojis(icon || '').trim().toLowerCase();
  const key = String(type || cleanIcon || '').trim().toLowerCase();

  const props = {
    size,
    strokeWidth: 1.75,
    className: className || undefined,
    'aria-hidden': true as const
  };

  switch (key) {
    case 'poll':
      return <BarChart3 {...props} />;
    case 'comment':
    case 'message':
      return <MessageSquare {...props} />;
    case 'announcement':
    case 'bell':
      return <Bell {...props} />;
    case 'form':
    case 'file':
      return <FileText {...props} />;
    case 'booking':
    case 'product':
    case 'shop':
    case 'shirt':
      return <ShoppingBag {...props} />;
    case 'link':
      return <ExternalLink {...props} />;
    case 'checkin':
    case 'map-pin':
      return <MapPin {...props} />;
    case 'registration':
    case 'ticket':
      return <Ticket {...props} />;
    case 'inquiry':
      return <HelpCircle {...props} />;
    case 'html':
      return <Code2 {...props} />;
    case 'globe':
      return <Globe {...props} />;
    case 'shield':
      return <Shield {...props} />;
    case 'camera':
      return <Camera {...props} />;
    case 'calendar':
      return <Calendar {...props} />;
    case 'info':
      return <Info {...props} />;
    default:
      return <Tag {...props} />;
  }
};

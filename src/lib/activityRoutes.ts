import type { Activity, ActivityType } from '../types/activity';

export type ActivityRouteSlug =
  | 'shop'
  | 'vote'
  | 'form'
  | 'register'
  | 'checkin'
  | 'comment'
  | 'announcement'
  | 'inquiry'
  | 'link'
  | 'html';

export type ActivityCategoryKey = 'all' | ActivityRouteSlug | 'other';

export const CANONICAL_ACTIVITY_SLUGS: readonly ActivityRouteSlug[] = [
  'shop',
  'vote',
  'form',
  'register',
  'checkin',
  'comment',
  'announcement',
  'inquiry',
  'link',
  'html'
] as const;

const SLUG_SET = new Set<string>(CANONICAL_ACTIVITY_SLUGS);

const SLUG_ALIASES: Record<string, ActivityRouteSlug> = {
  shop: 'shop',
  product: 'shop',
  booking: 'shop',
  commerce: 'shop',
  vote: 'vote',
  poll: 'vote',
  form: 'form',
  forms: 'form',
  register: 'register',
  registration: 'register',
  checkin: 'checkin',
  comment: 'comment',
  announcement: 'announcement',
  inquiry: 'inquiry',
  inquiries: 'inquiry',
  link: 'link',
  html: 'html'
};

export function isCanonicalActivitySlug(raw: unknown): raw is ActivityRouteSlug {
  return typeof raw === 'string' && SLUG_SET.has(raw.trim().toLowerCase());
}

export function normalizeActivitySlug(raw: unknown): ActivityRouteSlug | null {
  if (typeof raw !== 'string') return null;
  const key = raw.trim().toLowerCase();
  return SLUG_ALIASES[key] || null;
}

export function activityTypeToSlug(type: ActivityType | string | null | undefined): ActivityRouteSlug {
  const key = String(type || '').trim().toLowerCase();
  return SLUG_ALIASES[key] || 'announcement';
}

export function buildCategoryPath(category?: ActivityCategoryKey | string | null): string {
  if (!category || category === 'all') return '/activity';
  if (category === 'other') return '/activity?type=other';
  const slug = normalizeActivitySlug(category);
  return slug ? `/activity/${slug}` : '/activity';
}

export function buildActivityPath(
  taskOrId: Pick<Activity, 'id' | 'type'> | string,
  explicitType?: ActivityType | string | null
): string {
  if (typeof taskOrId === 'object' && taskOrId !== null) {
    const id = String(taskOrId.id || '').trim();
    if (!id) return '/activity';
    const slug = activityTypeToSlug(explicitType || taskOrId.type);
    return `/activity/${slug}/${encodeURIComponent(id)}`;
  }

  const id = String(taskOrId || '').trim();
  if (!id) return '/activity';
  if (explicitType) {
    const slug = activityTypeToSlug(explicitType);
    return `/activity/${slug}/${encodeURIComponent(id)}`;
  }
  return `/activity/item/${encodeURIComponent(id)}`;
}

export function matchesActivityCategory(
  task: Pick<Activity, 'type'>,
  category: ActivityCategoryKey
): boolean {
  if (category === 'all') return true;
  if (category === 'shop') {
    return task.type === 'booking' || task.type === 'product' || task.type === 'shop';
  }
  if (category === 'vote') return task.type === 'poll';
  if (category === 'register') return task.type === 'registration';
  if (category === 'other') return task.type === 'link' || task.type === 'html';
  return task.type === category;
}

export function getCategoryTitle(category: ActivityCategoryKey): string {
  switch (category) {
    case 'shop':
      return 'สินค้าและสั่งจอง';
    case 'vote':
      return 'โหวต';
    case 'form':
      return 'แบบฟอร์ม';
    case 'register':
      return 'ลงทะเบียน';
    case 'checkin':
      return 'เช็คชื่อ';
    case 'comment':
      return 'พูดคุย';
    case 'announcement':
      return 'ประกาศ';
    case 'inquiry':
      return 'สอบถาม';
    case 'link':
      return 'ลิงก์';
    case 'html':
      return 'เนื้อหากำหนดเอง';
    case 'other':
      return 'อื่นๆ';
    default:
      return 'กิจกรรม DE 06';
  }
}

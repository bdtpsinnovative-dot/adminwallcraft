export type AppMenuKey =
  | 'lead_checkin'
  | 'price_check'
  | 'stock_management'
  | 'pi_records'
  | 'pool_project'
  | 'tracking'
  | 'ai_expert'
  | 'ai_search'
  | 'price_check_ai_search';

export type AppMenuVisibility = Record<AppMenuKey, boolean>;

export const APP_MENU_ROW_ID = 'wallcraft_mobile_menu';

export const DEFAULT_APP_MENU_VISIBILITY: AppMenuVisibility = {
  lead_checkin: true,
  price_check: true,
  stock_management: true,
  pi_records: true,
  pool_project: true,
  tracking: false,
  ai_expert: true,
  ai_search: false,
  price_check_ai_search: true,
};

export interface AppMenuItemMeta {
  key: AppMenuKey;
  section: 'home' | 'price_check';
  title: string;
  subtitle: string;
  badgeHint?: string;
  accent: 'blue' | 'orange' | 'cyan' | 'violet' | 'indigo' | 'pink' | 'purple' | 'teal';
}

export const APP_MENU_ITEMS: AppMenuItemMeta[] = [
  {
    key: 'lead_checkin',
    section: 'home',
    title: 'Lead&Checkin',
    subtitle: 'ลีด&เช็คอิน',
    accent: 'blue',
  },
  {
    key: 'price_check',
    section: 'home',
    title: 'Price Check',
    subtitle: 'เช็คราคาสินค้า',
    accent: 'orange',
  },
  {
    key: 'stock_management',
    section: 'home',
    title: 'Stock Management',
    subtitle: 'เช็คสต็อกสินค้า',
    accent: 'cyan',
  },
  {
    key: 'pi_records',
    section: 'home',
    title: 'PI Records',
    subtitle: 'รายการสั่งซื้อ PI',
    accent: 'violet',
  },
  {
    key: 'pool_project',
    section: 'home',
    title: 'Pool Project',
    subtitle: 'โปรเจกต์ทั้งหมด',
    accent: 'indigo',
  },
  {
    key: 'tracking',
    section: 'home',
    title: 'เช็คการขนส่ง',
    subtitle: 'ติดตามสถานะ',
    badgeHint: 'ซ่อนไว้เริ่มต้น',
    accent: 'pink',
  },
  {
    key: 'ai_expert',
    section: 'home',
    title: 'AI Expert',
    subtitle: 'AIผู้เชี่ยวชาญ',
    accent: 'purple',
  },
  {
    key: 'ai_search',
    section: 'home',
    title: 'AI Search (หน้าหลัก)',
    subtitle: 'ค้นหารูปด้วยAI บนหน้า Home',
    badgeHint: 'ซ่อนไว้เริ่มต้น',
    accent: 'teal',
  },
  {
    key: 'price_check_ai_search',
    section: 'price_check',
    title: 'ปุ่ม AI Search ในหน้าเช็คราคา',
    subtitle: 'แสดงปุ่มค้นหารูปด้วย AI ข้างช่องค้นหา',
    accent: 'teal',
  },
];

export function normalizeMenuVisibility(raw: unknown): AppMenuVisibility {
  const result: AppMenuVisibility = { ...DEFAULT_APP_MENU_VISIBILITY };
  let parsed: unknown = raw;

  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return result;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return result;
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return result;
  }

  const record = parsed as Record<string, unknown>;
  for (const key of Object.keys(DEFAULT_APP_MENU_VISIBILITY) as AppMenuKey[]) {
    if (typeof record[key] === 'boolean') {
      result[key] = record[key] as boolean;
    }
  }

  return result;
}

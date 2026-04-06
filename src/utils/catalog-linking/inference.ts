export const inferMenuCategory = (menuName: string, currentCategory?: string) => {
  const name = (menuName || '').toLowerCase();
  const hasAny = (keys: string[]) => keys.some((key) => name.includes(key.toLowerCase()));
  if (hasAny(['เครื่องแกง', 'พริกแกง', 'เครื่องพริกแกง', 'master sauce', 'ซอส', 'น้ำสต๊อก'])) {
    return 'เครื่องแกง & Master Sauce';
  }
  if (hasAny(['น้ำจิ้ม', 'พริกน้ำปลา', 'ดิป', 'ยำ'])) {
    return 'เครื่องจิ้ม/เครื่องเคียง';
  }
  if (hasAny(['น้ำ', 'กาแฟ', 'ชา', 'โซดา', 'smoothie', 'juice'])) {
    return 'เครื่องดื่ม';
  }
  if (hasAny(['ทอด', 'เฟรนช์ฟราย', 'นักเก็ต', 'ทานเล่น', 'ของว่าง'])) {
    return 'ทานเล่น';
  }
  if (hasAny(['แกง', 'ผัด', 'ต้ม', 'ย่าง', 'กะเพรา', 'ข้าว'])) {
    return 'อาหารหลัก';
  }
  return currentCategory || 'อาหารหลัก';
};
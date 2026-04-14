import type { ConfigRow } from '../../../types';

export const configData: ConfigRow[] = [
  {category:'หมวดหมู่วัตถุดิบ',value:'ของสด, ของแห้ง, ผักสด, เครื่องปรุง, บรรจุภัณฑ์'},
  {category:'หมวดหมู่เมนู',value:'อาหารหลัก, กับข้าว, ทานเล่น, เครื่องดื่ม, เครื่องจิ้ม/เครื่องเคียง, เครื่องแกง & Master Sauce'},
  {category:'หมวดหมู่ค่าใช้จ่าย',value:'ค่าแรง, ค่าเช่า, ค่าน้ำ/ไฟ, ค่าการตลาด, จิปาถะ'},
  {
    category:'supplier_sync_source:makro_search_api',
    value:JSON.stringify({
      label:'Makro Search API',
      endpoint:'https://search.maknet.siammakro.cloud/search/api/v1/indexes/products/search',
    }),
  },
];
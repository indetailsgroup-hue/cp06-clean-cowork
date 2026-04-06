import type { SupplierSyncItem } from '../../../types';
import { mapStorageLabel } from './storage';

const containsAny = (text: string, words: string[]) => words.some((word) => text.includes(word));

const normalizePipeCategory = (value?: string) => (value || '').replace(/\s+/g, ' ').trim();

export const classifyByMakroTaxonomy = (item: SupplierSyncItem) => {
  const name = (item.name || '').toLowerCase();
  const rawL2 = normalizePipeCategory(item.taxonomy?.l2);
  const rawL3 = normalizePipeCategory(item.taxonomy?.l3);
  const rawL4 = normalizePipeCategory(item.taxonomy?.l4);
  const l2 = rawL2.toLowerCase();
  const l3 = rawL3.toLowerCase();
  const l4 = rawL4.toLowerCase();
  const search = `${name} ${l2} ${l3} ${l4}`;

  let mainCategory = 'ผัก และผลไม้ (Fruits & Veg)';
  let subCategory = 'ผัก (Vegetables) / ผักสด';
  let storage = mapStorageLabel(item.taxonomy?.l1);

  if (containsAny(search, ['fresh and frozen | pork', 'pork', 'หมู'])) {
    mainCategory = 'เนื้อหมู (Pork)';
    if (containsAny(search, ['pork offal', 'offal', 'เครื่องใน'])) subCategory = 'Pork | Pork Offal';
    else if (containsAny(search, ['savepak'])) subCategory = 'Pork | SAVEPAK';
    else if (containsAny(search, ['frozen pork', 'frozen', 'แช่แข็ง'])) subCategory = 'Pork | Frozen Pork';
    else subCategory = 'Pork | Fresh Pork';
    if (storage === 'สด (Fresh)') storage = containsAny(search, ['frozen', 'แช่แข็ง']) ? 'แช่แข็ง (Frozen)' : 'แช่เย็น (Chilled)';
  } else if (containsAny(search, ['fresh and frozen | chicken', 'poultry', 'chicken', 'ไก่'])) {
    mainCategory = 'เนื้อไก่ (Poultry)';
    if (containsAny(search, ['boneless', 'เลาะกระดูก', 'ไม่มีกระดูก'])) subCategory = 'ไม่มีกระดูก (Boneless)';
    else if (containsAny(search, ['frozen poultry', 'frozen', 'แช่แข็ง'])) subCategory = 'Poultry | Frozen Poultry';
    else subCategory = 'Poultry | Fresh Poultry';
    if (storage === 'สด (Fresh)') storage = containsAny(search, ['frozen', 'แช่แข็ง']) ? 'แช่แข็ง (Frozen)' : 'แช่เย็น (Chilled)';
  } else if (containsAny(search, ['fresh and frozen | beef', 'beef', 'วัว', 'เนื้อวัว'])) {
    mainCategory = 'เนื้อวัว (Beef)';
    subCategory = 'เนื้อบด / ชิ้นส่วน (Ground / Cuts)';
    if (storage === 'สด (Fresh)') storage = containsAny(search, ['frozen', 'แช่แข็ง']) ? 'แช่แข็ง (Frozen)' : 'แช่เย็น (Chilled)';
  } else if (containsAny(search, ['fresh and frozen | salmon', 'salmon', 'แซลมอน', 'fjord trout', 'เทราต์'])) {
    mainCategory = 'แซลมอน (Salmon)';
    subCategory = 'แซลมอนสด / บริการแล่ (Filleting Service)';
    if (storage === 'สด (Fresh)') storage = 'แช่เย็น (Chilled)';
  } else if (containsAny(search, ['fresh and frozen | seafood', 'seafood', 'กุ้ง', 'หอย', 'ปู', 'ปลา'])) {
    mainCategory = 'อาหารทะเล (Seafood)';
    subCategory = 'หอย / กุ้ง / ปู (Mollusk & Crustacean)';
    if (storage === 'สด (Fresh)') storage = containsAny(search, ['frozen', 'แช่แข็ง']) ? 'แช่แข็ง (Frozen)' : 'แช่เย็น (Chilled)';
  } else if (containsAny(search, ['fresh and frozen | dairy & eggs station', 'dairy', 'milk', 'egg', 'cheese', 'นม', 'ไข่', 'ชีส'])) {
    mainCategory = 'นม ไข่และชีส (Dairy, Egg & Cheese)';
    subCategory = 'ชีสผสม (Mixed Cheese) / นมสด';
    if (storage === 'สด (Fresh)') storage = 'แช่เย็น (Chilled)';
  } else if (containsAny(search, ['fresh and frozen | bakery', 'bakery', 'flour', 'yeast', 'แป้ง', 'ยีสต์', 'nut'])) {
    mainCategory = 'วัตถุดิบเบเกอรี่ และถั่ว';
    subCategory = 'แป้ง / ยีสต์ / ผงฟู (Flour / Yeast)';
    storage = 'ห้อง (Room Temp)';
  } else if (containsAny(search, ['fresh and frozen | spice & sauce', 'spice', 'seasoning', 'condiment', 'น้ำปลา', 'เครื่องปรุง', 'เครื่องเทศ'])) {
    mainCategory = 'เครื่องปรุงและเครื่องเทศ';
    subCategory = 'เครื่องเทศบด / เครื่องปรุง (Spices / Condiment)';
    storage = 'ห้อง (Room Temp)';
  } else if (containsAny(search, ['fresh and frozen | noodle essentials', 'noodle', 'pasta', 'sauce', 'เส้น', 'ซอส'])) {
    mainCategory = 'เส้นและซอส (Noodles & Sauces)';
    subCategory = 'ซอสปรุงรส / พาสต้า (Sauce / Pasta)';
    storage = 'ห้อง (Room Temp)';
  } else if (containsAny(search, ['ready to cook', 'ready to eat', 'พร้อมปรุง', 'พร้อมทาน', 'french fries', 'ติ่มซำ'])) {
    mainCategory = 'อาหารพร้อมปรุงพร้อมทาน';
    subCategory = 'อาหารสำเร็จรูป (Ready to Cook/Eat)';
    storage = 'แช่แข็ง (Frozen)';
  } else {
    mainCategory = 'ผัก และผลไม้ (Fruits & Veg)';
    const fruitVegScope = `${rawL2} ${rawL3} ${rawL4} ${search}`.toLowerCase();
    const isVegetableLane = containsAny(fruitVegScope, ['vegetable', 'vegetables', 'ผัก']);
    const isFruitLane = containsAny(fruitVegScope, ['fruit', 'fruits', 'ผลไม้']);
    const isSaladLane = containsAny(fruitVegScope, ['salad', 'สลัด']);

    if (isSaladLane) {
      subCategory = 'สลัด (Salad)';
      storage = 'สด (Fresh)';
    } else if (isFruitLane && !isVegetableLane) {
      if (containsAny(search, ['frozen', 'แช่แข็ง'])) {
        subCategory = 'ผลไม้ (Fruits) / ผลไม้แช่แข็ง';
        storage = 'แช่แข็ง (Frozen)';
      } else if (containsAny(search, ['processed', 'แปรรูป', 'อบแห้ง'])) {
        subCategory = 'ผลไม้ (Fruits) / ผลไม้แปรรูป';
        storage = 'ห้อง (Room Temp)';
      } else if (containsAny(search, ['imported', 'นำเข้า'])) {
        subCategory = 'ผลไม้ (Fruits) / ผลไม้นำเข้า';
        storage = 'สด (Fresh)';
      } else {
        subCategory = 'ผลไม้ (Fruits) / ผลไม้ท้องถิ่น';
        storage = 'สด (Fresh)';
      }
    } else if (containsAny(fruitVegScope, ['mushroom', 'เห็ด'])) {
      subCategory = 'ผัก (Vegetables) / เห็ด';
      storage = 'สด (Fresh)';
    } else if (containsAny(fruitVegScope, ['frozen vegetable', 'ผักแช่แข็ง'])) {
      subCategory = 'ผัก (Vegetables) / ผักแช่แข็ง';
      storage = 'แช่แข็ง (Frozen)';
    } else if (containsAny(fruitVegScope, ['dried vegetable', 'ผักอบแห้ง', 'อบแห้ง'])) {
      subCategory = 'ผัก (Vegetables) / ผักอบแห้ง';
      storage = 'ห้อง (Room Temp)';
    } else if (containsAny(fruitVegScope, ['imported', 'organic', 'ผักนำเข้า', 'ออร์แกนิก', 'ออร์นิก'])) {
      subCategory = 'ผัก (Vegetables) / ผักนำเข้าและผักออร์แกนิก';
      storage = 'สด (Fresh)';
    } else if (containsAny(search, ['frozen', 'แช่แข็ง'])) {
      subCategory = 'ผัก (Vegetables) / ผักแช่แข็ง';
      storage = 'แช่แข็ง (Frozen)';
    } else {
      subCategory = 'ผัก (Vegetables) / ผักสด';
      storage = 'สด (Fresh)';
    }
  }

  if (rawL3.includes('|')) {
    const left = rawL3.split('|')[0].trim().toLowerCase();
    const belongsToMain =
      (mainCategory.includes('(Pork)') && left === 'pork') ||
      (mainCategory.includes('(Poultry)') && (left === 'poultry' || left === 'chicken')) ||
      (mainCategory.includes('(Beef)') && left === 'beef') ||
      (mainCategory.includes('(Salmon)') && left === 'salmon') ||
      (mainCategory.includes('(Seafood)') && left === 'seafood');
    if (belongsToMain) subCategory = rawL3;
  }

  return { storage, mainCategory, subCategory };
};
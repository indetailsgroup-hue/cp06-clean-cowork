import type { MenuRow } from '../../types';
import { foundationMenuData } from './menu-data/foundationMenuData';
import { kapraoMenuData } from './menu-data/kapraoMenuData';
import { oysterSauceVegetableMenuData } from './menu-data/oysterSauceVegetableMenuData';
import { leafyVegetableMenuData } from './menu-data/leafyVegetableMenuData';
import { cruciferVegetableMenuData } from './menu-data/cruciferVegetableMenuData';
import { mixedVegetableMenuData } from './menu-data/mixedVegetableMenuData';
import { sauceBaseMenuData } from './menu-data/sauceBaseMenuData';
import { curryAndSpecialtyMenuData } from './menu-data/curryAndSpecialtyMenuData';

export const menuData: MenuRow[] = [
  ...foundationMenuData,
  ...kapraoMenuData,
  ...oysterSauceVegetableMenuData,
  ...leafyVegetableMenuData,
  ...cruciferVegetableMenuData,
  ...mixedVegetableMenuData,
  ...sauceBaseMenuData,
  ...curryAndSpecialtyMenuData,
];

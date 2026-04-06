import type { IngredientRow } from '../../types';
import { chiliIngredientsData } from './ingredients-data/chiliIngredientsData';
import { seasoningIngredientsData } from './ingredients-data/seasoningIngredientsData';
import { sousVideProteinIngredientsData } from './ingredients-data/sousVideProteinIngredientsData';
import { herbAndAromaticIngredientsData } from './ingredients-data/herbAndAromaticIngredientsData';
import { seafoodIngredientsData } from './ingredients-data/seafoodIngredientsData';
import { marketProduceIngredientsData } from './ingredients-data/marketProduceIngredientsData';
import { additionalProteinIngredientsData } from './ingredients-data/additionalProteinIngredientsData';
import { pantryStapleIngredientsData } from './ingredients-data/pantryStapleIngredientsData';

export const ingredientsData: IngredientRow[] = [
  ...chiliIngredientsData,
  ...seasoningIngredientsData,
  ...sousVideProteinIngredientsData,
  ...herbAndAromaticIngredientsData,
  ...seafoodIngredientsData,
  ...marketProduceIngredientsData,
  ...additionalProteinIngredientsData,
  ...pantryStapleIngredientsData,
];

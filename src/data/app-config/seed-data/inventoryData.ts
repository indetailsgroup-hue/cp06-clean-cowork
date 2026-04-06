import type { InventoryRow } from '../../../types';

export const inventoryData: InventoryRow[] = [
  {id:'RM-001',name:'น้ำมันปาล์ม',qty:2.5,unit:'L',min:5,status:'critical'},
  {id:'RM-002',name:'อกไก่',qty:1.2,unit:'kg',min:10,status:'critical'},
  {id:'RM-003',name:'ซอสปรุงรสสูตร 2',qty:0.5,unit:'L',min:2,status:'critical'},
  {id:'RM-004',name:'ข้าวหอมมะลิ',qty:45,unit:'kg',min:20,status:'normal'},
  {id:'RM-005',name:'พริกขี้หนู',qty:0.8,unit:'kg',min:1,status:'low'},
];
export class Categories {
  constructor(private categoryId:number, private name:string, private icon:string, private sort_order:number) {}
  getCategoryId(){return this.categoryId;} getName(){return this.name;} getIcon(){return this.icon;} getSort_order(){return this.sort_order;}
  toJSON(){return {id:this.categoryId,name:this.name,icon:this.icon,sort_order:this.sort_order};}
}
export abstract class CustomizationOption {
  constructor(private id:string, private name:string, private groupName:string, private defaultSelected=false){}
  getId(){return this.id;} getName(){return this.name;} getGroupName(){return this.groupName;}
  abstract calculateAdditionalPrice():number;
  toJSON(){return {id:this.id,label:this.name,groupName:this.groupName,price:this.calculateAdditionalPrice(),default:this.defaultSelected};}
}
export class PaidCustomizationOption extends CustomizationOption {
  constructor(id:string,name:string,groupName:string,private additionalPrice:number){super(id,name,groupName);}
  calculateAdditionalPrice(){return this.additionalPrice;}
}
export class FreeCustomizationOption extends CustomizationOption {calculateAdditionalPrice(){return 0;}}
export function optionsFor(category:string):CustomizationOption[]{
  switch(category){
    case 'Main Dishes':return [new PaidCustomizationOption('cheese','Extra cheese','Add-ons',5),new PaidCustomizationOption('egg','Extra egg','Add-ons',5)];
    case 'Side Dishes':return [new FreeCustomizationOption('ketchup','Ketchup packet','Sauce')];
    case 'Drinks':return [new FreeCustomizationOption('none','No sugar','Sugar'),new FreeCustomizationOption('half','Half sugar','Sugar'),new FreeCustomizationOption('full','Full sugar','Sugar',true)];
    default:return [];
  }
}
export class MenuItem {
  private customizationOptions:CustomizationOption[];
  constructor(private itemId:number,private name:string,private price:number,private description:string,private is_available:boolean,private image:string,private category:string){this.customizationOptions=optionsFor(category);}
  getCategory(){return this.category;} getItemId(){return this.itemId;} getName(){return this.name;} getPrice(){return this.price;} getDescription(){return this.description;} getIsAvailable(){return this.is_available;} getImage(){return this.image;} getCustomizationOptions(){return [...this.customizationOptions];}
  toJSON(){return {id:this.itemId,name:this.name,price:this.price,description:this.description,is_available:this.is_available,image:this.image,category:this.category,options:this.customizationOptions,optionType:this.category==='Drinks'?'radio':'checkbox'};}
}
export class Menu {
  constructor(private items:MenuItem[],private categories:Categories[]){}
  getItems(){return [...this.items];} getCategories(){return [...this.categories];}
  findItem(itemId:number){const item=this.items.find(i=>i.getItemId()===itemId);if(!item||!item.getIsAvailable())throw new Error('Item unavailable');return item;}
}
export class CustomizationSelection {
  constructor(private name:string,private additionalPrice:number){}
  getName(){return this.name;} getAdditionalPrice(){return this.additionalPrice;}
  toJSON(){return {name:this.name,additionalPrice:this.additionalPrice};}
}
export class OrderItem {
  private selectedCustomizations:CustomizationSelection[]=[];
  constructor(private menuItem:MenuItem,private quantity:number,public readonly lineId:string){if(!Number.isInteger(quantity)||quantity<1||quantity>99)throw new Error('Quantity must be 1–99');}
  getMenuItem(){return this.menuItem;} getQuantity(){return this.quantity;} getUnitPrice(){return this.menuItem.getPrice()+this.selectedCustomizations.reduce((n,o)=>n+o.getAdditionalPrice(),0);}
  getSelectedCustomizations(){return [...this.selectedCustomizations];}
  matches(other:OrderItem){return this.menuItem.getItemId()===other.menuItem.getItemId() && JSON.stringify(this.selectedCustomizations.map(x=>x.getName()).sort())===JSON.stringify(other.selectedCustomizations.map(x=>x.getName()).sort()) && this.getUnitPrice()===other.getUnitPrice();}
  increaseQuantity(amount:number){this.quantity+=amount;}
  addCustomization(option:CustomizationOption){this.selectedCustomizations.push(new CustomizationSelection(option.getName(),option.calculateAdditionalPrice()));}
  calculateSubtotal(){return this.getUnitPrice()*this.quantity;}
  toJSON(){return {id:this.lineId,product:this.menuItem,quantity:this.quantity,unitPrice:this.getUnitPrice(),subtotal:this.calculateSubtotal(),note:this.selectedCustomizations.map(o=>o.getName()+(o.getAdditionalPrice()?` (+NT$${o.getAdditionalPrice()})`:'')).join(', ')};}
}
export function createLine(menu:Menu,itemId:unknown,quantity:unknown,optionIds:unknown,lineId:string){
  if(typeof itemId!=='number'||typeof quantity!=='number'||!Array.isArray(optionIds)||optionIds.some(x=>typeof x!=='string')||new Set(optionIds).size!==optionIds.length)throw new Error('Invalid item or options');
  const item=menu.findItem(itemId),options=item.getCustomizationOptions(),line=new OrderItem(item,quantity,lineId);
  if(options.some(o=>o.getGroupName()==='Sugar')&&optionIds.length!==1)throw new Error('Choose exactly one sugar level');
  for(const id of optionIds){const option=options.find(o=>o.getId()===id);if(!option)throw new Error('Invalid customization');line.addCustomization(option);}
  return line;
}
export enum OrderStatus { Draft='Draft', Submitted='Submitted' }
export class Order {
  private status=OrderStatus.Draft; private items:OrderItem[]=[]; private sequence=0;
  constructor(private orderId:string){}
  getOrderId(){return this.orderId;} getStatus(){return this.status;} getItems(){return [...this.items];}
  private assertDraft(){if(this.status!==OrderStatus.Draft)throw new Error('Order already submitted');}
  addItem(menu:Menu,itemId:unknown,quantity:unknown,optionIds:unknown){this.assertDraft();const line=createLine(menu,itemId,quantity,optionIds,String(++this.sequence));const existing=this.items.find(i=>i.matches(line));if(existing)existing.increaseQuantity(line.getQuantity());else this.items.push(line);}
  removeItem(lineId:string){this.assertDraft();this.items=this.items.filter(i=>i.lineId!==lineId);}
  calculateTotal(){return this.items.reduce((n,i)=>n+i.calculateSubtotal(),0);}
  submit(){this.assertDraft();if(!this.items.length)throw new Error('Cart is empty');this.status=OrderStatus.Submitted;}
}
export interface DiscountPolicy {calculateDiscount(order:Order, eligibleSubtotal?:number):number;}
// Every complete main + side + drink set earns NT$20, regardless of customization.
export class ComboDiscount implements DiscountPolicy {
  countCombos(order:Order):number {
    const quantities:Record<string,number>={'Main Dishes':0,'Side Dishes':0,'Drinks':0};
    for(const line of order.getItems()){
      const category=line.getMenuItem().getCategory();
      if(Object.hasOwn(quantities,category)) quantities[category]+=line.getQuantity();
    }
    return Math.min(quantities['Main Dishes'],quantities['Side Dishes'],quantities['Drinks']);
  }
  calculateDiscount(order:Order){return this.countCombos(order)*20;}
}
export class NoDiscount implements DiscountPolicy {calculateDiscount(_order:Order){return 0;}}
export class StudentDiscount implements DiscountPolicy {calculateDiscount(order:Order,eligibleSubtotal=order.calculateTotal()){return Math.round(eligibleSubtotal*0.10);}}
export class FacultyDiscount implements DiscountPolicy {calculateDiscount(order:Order,eligibleSubtotal=order.calculateTotal()){return Math.round(eligibleSubtotal*0.05);}}
export class Checkout {
  private selectedDiscount:DiscountPolicy=new NoDiscount(); private rate=0;
  private comboPolicy=new ComboDiscount();
  constructor(private order:Order){}
  selectDiscount(rate:number){if(this.order.getStatus()!==OrderStatus.Draft)throw new Error('Order already submitted');if(![0,5,10].includes(rate))throw new Error('Invalid discount');this.rate=rate;this.selectedDiscount=rate===10?new StudentDiscount():rate===5?new FacultyDiscount():new NoDiscount();}
  calculateComboTotal(){return this.order.calculateTotal()-this.comboPolicy.calculateDiscount(this.order);}
  calculateIdentityDiscount(){return this.selectedDiscount.calculateDiscount(this.order,this.calculateComboTotal());}
  calculateFinalTotal(){return this.calculateComboTotal()-this.calculateIdentityDiscount();}
  snapshot(){return {orderId:this.order.getOrderId(),status:this.order.getStatus(),items:this.order.getItems(),count:this.order.getItems().reduce((n,i)=>n+i.getQuantity(),0),subtotal:this.order.calculateTotal(),comboCount:this.comboPolicy.countCombos(this.order),comboDiscount:this.comboPolicy.calculateDiscount(this.order),comboTotal:this.calculateComboTotal(),identityDiscount:this.calculateIdentityDiscount(),discount:this.comboPolicy.calculateDiscount(this.order)+this.calculateIdentityDiscount(),total:this.calculateFinalTotal(),discountRate:this.rate/100};}
}

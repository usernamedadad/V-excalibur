type Dimensions={width:number;height:number};
/** Library references have known intrinsic proportions. Supplying omitted
 * dimensions is deterministic; explicit invalid dimensions remain errors. */
export function supplyLibraryDimensions(value:unknown,sizes:ReadonlyMap<string,Dimensions>){
 if(!value||typeof value!=='object')return value;
 const element=value as Record<string,unknown>;if(element.type!=='library')return value;
 const size=sizes.get(String(element.libraryItemId));if(!size||!(size.width>0&&size.height>0))return value;
 const ratio=size.width/size.height;
 let width=element.width,height=element.height;
 if(width===undefined&&height===undefined){width=Math.min(120,90*ratio);height=Number(width)/ratio;}
 else if(width===undefined&&typeof height==='number')width=height*ratio;
 else if(height===undefined&&typeof width==='number')height=width/ratio;
 return {...element,width,height};
}

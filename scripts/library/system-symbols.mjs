import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import * as icons from 'lucide-react';
import {parseHTML} from 'linkedom';
import {parsePath,absolutize,normalize} from 'path-data-parser';
import {readFile,writeFile} from 'node:fs/promises';

const rows=[
 ['Waypoints','API gateway',['API网关','网关','API gateway'],'网络请求接入和分发；不是厂商产品标志。'],
 ['Network','Service registry',['服务注册中心','服务发现','service registry'],'多个相连节点，表示服务注册和发现。'],
 ['SlidersHorizontal','Configuration service',['配置中心','配置管理','configuration service'],'调节滑杆，表示配置参数管理。'],
 ['PanelsTopLeft','Web browser',['浏览器','网页','Web browser'],'带顶栏的浏览器窗口，表示网页访问端。'],
 ['ListOrdered','Message queue',['消息队列','事件队列','message queue'],'有顺序的消息列表，表示排队处理；不是特定中间件。'],
 ['CreditCard','Payment card',['支付','付款','银行卡','payment'],'带磁条的支付卡，不表示特定支付平台。'],
 ['ShoppingCart','Shopping cart',['购物车','购物篮','shopping cart'],'双轮购物车，表示购买商品。'],
 ['Package','Inventory package',['库存','包裹','商品包裹','inventory'],'封装纸箱，表示库存或包裹。'],
 ['Truck','Delivery truck',['配送','物流','货车','delivery'],'带车厢的货车，表示配送物流。'],
 ['ReceiptText','Order receipt',['订单','收据','订单单据','order receipt'],'带明细横线的收据，表示订单单据。'],
 ['Cable','OCI FastConnect',['FastConnect','OCI 专线','专线互联','private virtual circuit','DRG attachment'],'双端连接器与专线，表示 OCI 私有互联；不是 Oracle 官方产品标志。'],
];
export const systemSymbolDefinitions=Object.fromEntries(rows.map(([,name,aliases,appearance],i)=>[
 `lib-system-symbols-${i}`,{active:true,name,aliases,appearance,family:`system-symbols-${i}`,introducedIn:i===10?22:21,tintable:true}
]));

function pathStrokes(d){
 const strokes=[];let points=[],current=[0,0],start=[0,0];
 const flush=()=>{if(points.length>1)strokes.push(points);points=[];};
 for(const {key,data} of normalize(absolutize(parsePath(d)))){
  if(key==='M'){flush();current=data;start=data;points=[data];}
  if(key==='L'){current=data;points.push(data);}
  if(key==='Z'){points.push(start);current=start;}
  if(key==='C'){
   const [x,y]=current,[a,b,c,e,f,g]=data;
   for(let n=1;n<=16;n++){const t=n/16,u=1-t;points.push([u*u*u*x+3*u*u*t*a+3*u*t*t*c+t*t*t*f,u*u*u*y+3*u*u*t*b+3*u*t*t*e+t*t*t*g]);}
   current=[f,g];
  }
 }
 flush();return strokes;
}
export function parts(svg,id){
 const {document}=parseHTML(svg);const elements=[];
 for(const node of document.querySelectorAll('path,circle,rect,line,polyline,polygon,ellipse')){
  const number=key=>Number(node.getAttribute(key)||0),type=node.localName;
  const common={id:`${id}-${elements.length}`,strokeColor:'#364152',backgroundColor:'transparent',fillStyle:'solid',strokeWidth:1.5,roughness:1,opacity:100,angle:0,groupIds:[id],seed:elements.length+1};
  if(['circle','ellipse','rect'].includes(type)){
   const circle=type!=='rect',rx=type==='circle'?number('r'):number('rx'),ry=type==='circle'?rx:number('ry');
   elements.push({...common,type:circle?'ellipse':'rectangle',x:(circle?number('cx')-rx:number('x'))*3,y:(circle?number('cy')-ry:number('y'))*3,width:(circle?rx*2:number('width'))*3,height:(circle?ry*2:number('height'))*3,...(!circle&&number('rx')?{roundness:{type:3}}:{})});continue;
  }
  const d=type==='path'?node.getAttribute('d'):type==='line'?`M${number('x1')} ${number('y1')}L${number('x2')} ${number('y2')}`:`M${node.getAttribute('points')}${type==='polygon'?'Z':''}`;
  for(const points of pathStrokes(d)){
   const [x,y]=points[0],relative=points.map(([px,py])=>[+(3*(px-x)).toFixed(4),+(3*(py-y)).toFixed(4)]);
   elements.push({...common,id:`${id}-${elements.length}`,type:'line',x:x*3,y:y*3,points:relative,width:Math.max(...relative.map(p=>p[0]))-Math.min(...relative.map(p=>p[0])),height:Math.max(...relative.map(p=>p[1]))-Math.min(...relative.map(p=>p[1])),startArrowhead:null,endArrowhead:null});
  }
 }
 return elements;
}
export async function appendSystemSymbols(catalog){
 const libraryItems=rows.map(([icon],i)=>({id:`community-system-symbols-${i}`,status:'unpublished',created:1,elements:parts(renderToStaticMarkup(React.createElement(icons[icon])),`system-symbols-${i}`)}));
 await writeFile('public/libraries/system-symbols.excalidrawlib',JSON.stringify({type:'excalidrawlib',version:2,source:'https://lucide.dev',libraryItems}));
 const license=await readFile('node_modules/lucide-react/LICENSE','utf8');await writeFile('public/libraries/LICENSE-lucide',license);
 catalog.packs.push({id:'system-symbols',name:'系统与业务符号',url:'/libraries/system-symbols.excalidrawlib',source:'https://github.com/lucide-icons/lucide/tree/0.468.0',license:'ISC',licenseUrl:'/libraries/LICENSE-lucide',authors:[{name:'Lucide contributors',url:'https://lucide.dev'}],seedVersion:22});
 rows.forEach(([,name],i)=>catalog.items.push({id:`lib-system-symbols-${i}`,packId:'system-symbols',itemIndex:i,name,width:72,height:72}));
}

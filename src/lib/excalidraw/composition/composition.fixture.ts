import {parseCompositionPlan} from './plan';
export const compositionFixture=()=>parseCompositionPlan({title:'业务架构',direction:'column',
 view:{kind:'application',focus:'订单业务的接入、处理与数据归属',boundary:'订单系统',level:'应用组件'},arrangement:'relations',subjects:[
  {id:'web',name:'Web端',kind:'object',presentation:'illustration',depiction:{object:'电脑',description:'显示器',queries:['电脑'],features:[]}},
  {id:'gateway',name:'API网关',kind:'capability',presentation:'bar',depiction:{object:'',description:'',queries:[],features:[]}},
  {id:'orders',name:'订单服务',kind:'capability',presentation:'card',depiction:{object:'订单单据',description:'订单明细',queries:['order receipt'],features:['订单号','金额']}},
  {id:'database',name:'订单库',kind:'resource',presentation:'illustration',ownerId:'orders',depiction:{object:'数据库',description:'圆柱',queries:['database'],features:[]}},
  {id:'events',name:'消息队列',kind:'resource',presentation:'bar',depiction:{object:'',description:'',queries:[],features:[]}},
],groups:[{id:'access',title:'访问与接入',role:'scope',direction:'column',appearance:'tint',children:['web','gateway']},
 {id:'business',title:'业务范围',role:'scope',direction:'row',appearance:'outline',children:['orders']},
 {id:'support',title:'支撑',role:'scope',direction:'row',appearance:'none',children:['events']}],roots:['access','business','support'],
 relations:[{id:'entry',from:'web',to:'gateway',kind:'request',direction:'forward'},
  {id:'route',from:'gateway',to:'orders',kind:'request',direction:'forward'},
  {id:'data',from:'orders',to:'database',kind:'data',direction:'forward'},
  {id:'shared',from:'business',to:'events',kind:'event',direction:'both'}]});

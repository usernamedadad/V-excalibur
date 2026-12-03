import type { MaterialPolicy } from './curation';

// Narrow depiction names, not broad technical categories. An available wallet
// must not turn every capability in a system diagram into a payment object.
const subjects = [
  { aliases: ['购物车', 'cart'], depictionFor: /购物车|\b(?:shopping cart|cart)\b/i,
    appearance: '购物推车轮廓，包含把手、车篮、底架和两个轮子；无文字，不是电脑。' },
  { aliases: ['购物袋', '商品'], depictionFor: /购物袋|商品|\b(?:shopping bag|product|goods)\b/i,
    appearance: '带弧形提手的购物袋轮廓；无文字，可表示商品，不是服务器机箱。' },
  { aliases: ['订单', '单据'], depictionFor: /订单|单据|\b(?:order|receipt)\b/i,
    appearance: '含多行条目的竖向单据，底部锯齿边；无文字，不是通用服务图标。' },
  { aliases: ['钱包', '支付'], depictionFor: /钱包|支付|\b(?:wallet|payment)\b/i,
    appearance: '横向钱包，含卡片开口、搭扣和圆形扣点；无文字，不是数据库。' },
  { aliases: ['仓库', '库存'], depictionFor: /仓库|库存|\b(?:warehouse|inventory)\b/i,
    appearance: '尖屋顶仓库正面，含外墙及卷帘门；无文字，不是云朵。' },
  { aliases: ['应用窗口', '第三方应用', '合作方应用'], depictionFor: /应用窗口|第三方应用|合作方应用|\b(?:application window|third.party app|partner app)\b/i,
    appearance: '两个叠放的应用窗口，前景有标题栏和代码括号；无文字，不表示用户群。' },
  { aliases: ['请求路由', 'API 网关', 'API网关'], depictionFor: /请求路由|API\s*网关|\bAPI\s+gateway\b/i,
    appearance: '一个入口经分支线路指向三个出口，表示请求分发的概念轮廓；无文字、无厂商品牌，不是 BPMN 判断菱形。' },
];

export function genericIllustrationPolicy(index: number): MaterialPolicy | undefined {
  const subject = subjects[index];
  return subject ? { ...subject, explicitTerms: subject.aliases, priority: 20 } : undefined;
}

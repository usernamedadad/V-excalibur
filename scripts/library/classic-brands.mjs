export const classicBrandPacks = [
  {id:'common-web-apps',name:'常见 Web 应用与品牌',kind:'brand',source:'kinghavok/some-common-cloud-apps.excalidrawlib',seedVersion:7,
    names:['Mailchimp','GoDaddy','Zapier','monday.com','Facebook','Instagram','TikTok','Stripe','NetSuite','WooCommerce','WordPress','ActiveCampaign','Microsoft Office (classic logo)','Canva','Hootsuite'],
    keep:Array.from({length:15},(_,i)=>i),authors:[{name:'Shane Williams',url:'https://github.com/KingHavok'}]},
  {id:'microsoft-apps',name:'Microsoft 应用与 Power Platform',kind:'brand',source:'zesty-lemur/microsoft-apps.excalidrawlib',seedVersion:7,
    names:['Microsoft Dataverse','Visual Studio Code','Microsoft SharePoint','Microsoft Power BI','Microsoft Outlook','Microsoft Power Automate','Microsoft Power Apps','Microsoft Power Virtual Agents'],
    keep:[0,2,3,4,5,6,7],authors:[{name:'Zesty-Lemur',url:'https://github.com/zesty-lemur'}]},
];
const webAliases=[['MailChimp'],['GoDaddy'],['Zapier'],['Monday.com'],['Facebook','脸书'],['Instagram'],['TikTok','国际版抖音'],['Stripe','Stripe支付'],['NetSuite','Oracle NetSuite'],['WooCommerce'],['WordPress'],['ActiveCampaign'],['Microsoft Office','Office 365','Office365','微软Office'],['Canva','可画'],['Hootsuite']];
const msAliases=[['Dataverse','微软Dataverse'],['VS Code','VSCode'],['SharePoint','微软SharePoint'],['Power BI','PowerBI','微软PowerBI'],['Microsoft Outlook','Outlook邮箱'],['Power Automate','PowerAutomate'],['Power Apps','PowerApps'],['Power Virtual Agents','Microsoft Virtual Agents','微软虚拟代理']];
export const classicBrandDefinitions = {};
for(const [group,aliases] of [['common-web-apps',webAliases],['microsoft-apps',msAliases]]){
 const pack=classicBrandPacks.find(p=>p.id===group);
 pack.names.forEach((name,index)=>{classicBrandDefinitions[`lib-${group}-${index}`]={aliases:aliases[index],
  appearance:`${name} 的社区原生可编辑品牌图案，仅表示该产品或品牌；不是同类通用业务能力的占位图。${group==='microsoft-apps'&&index===7?'源图为 Power Virtual Agents 的社区历史图标。':''}`};});
}
